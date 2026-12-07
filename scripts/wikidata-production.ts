import { mkdir, readFile, writeFile } from "node:fs/promises";
import { getAdminDb } from "../src/lib/firebase/admin";
import { filterBrokenLinks } from "../src/lib/wikidata/links";
import {
  planWikidataMatches,
  type ExistingAppRecord,
} from "../src/lib/wikidata/matching";
import {
  mapRawWikidataItem,
  type RejectedWikidataCandidate,
  type WikidataCandidate,
} from "../src/lib/wikidata/metadata";
import {
  applyWikidataPlan,
  approveMatchesSchema,
  assertProductionTarget,
  loadExistingFirestoreState,
} from "../src/lib/wikidata/production";
import { fetchWikidataItems } from "../src/lib/wikidata/sparql";

interface ParsedCliArgs {
  apply: boolean;
  confirmProject: string | undefined;
  approveMatchesPath: string | undefined;
  reportPath: string;
}

function parseCliArgs(argv: readonly string[]): ParsedCliArgs {
  let apply = false;
  let confirmProject: string | undefined;
  let approveMatchesPath: string | undefined;
  let reportPath = ".local/wikidata-dry-run.json";

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === "--apply") {
      apply = true;
    } else if (arg === "--confirm-project") {
      confirmProject = argv[i + 1];
      if (!confirmProject) {
        throw new Error("--confirm-project requires a project ID.");
      }
      i += 1;
    } else if (arg === "--approve-matches") {
      approveMatchesPath = argv[i + 1];
      if (!approveMatchesPath) {
        throw new Error("--approve-matches requires a JSON file path.");
      }
      i += 1;
    } else if (arg === "--report-path") {
      reportPath = argv[i + 1] ?? reportPath;
      if (!argv[i + 1]) {
        throw new Error("--report-path requires a file path.");
      }
      i += 1;
    } else {
      throw new Error(
        `Unknown argument "${arg}". Usage: npm run wikidata:production [-- --apply --confirm-project <project-id>] [-- --approve-matches <json-path>] [-- --report-path <path>]. Default is dry-run.`,
      );
    }
  }

  if ((apply && !confirmProject) || (!apply && confirmProject)) {
    throw new Error(
      "Usage: npm run wikidata:production [-- --apply --confirm-project <project-id>]. Default is dry-run.",
    );
  }

  return { apply, confirmProject, approveMatchesPath, reportPath };
}

function canAttemptFirestoreRead(): boolean {
  return Boolean(
    process.env.FIRESTORE_EMULATOR_HOST ||
      process.env.FIREBASE_PROJECT_ID ||
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
      process.env.GOOGLE_APPLICATION_CREDENTIALS,
  );
}

async function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  if (cli.apply) {
    assertProductionTarget(process.env.FIREBASE_PROJECT_ID, cli.confirmProject);
  }

  let approveMatches: Record<string, string> = {};
  if (cli.approveMatchesPath) {
    const raw = await readFile(cli.approveMatchesPath, "utf8");
    approveMatches = approveMatchesSchema.parse(JSON.parse(raw));
  }

  const batchId = `wikidata-${new Date().toISOString().slice(0, 10)}`;
  console.error("[wikidata] Querying Wikidata SPARQL endpoint...");
  const rawItems = await fetchWikidataItems();

  const eligibleCandidates: WikidataCandidate[] = [];
  const rejectedMetadata: RejectedWikidataCandidate[] = [];
  for (const item of rawItems) {
    const mapped = mapRawWikidataItem(item);
    if (mapped.ok) {
      eligibleCandidates.push(mapped.candidate);
    } else {
      rejectedMetadata.push(mapped.rejected);
    }
  }

  console.error(
    `[wikidata] Fetched ${rawItems.length} SPARQL items -> ${eligibleCandidates.length} eligible (${rejectedMetadata.length} rejected on metadata). Checking links (concurrency=5)...`,
  );
  const linkResult = await filterBrokenLinks(eligibleCandidates, {
    concurrency: 5,
    onProgress: (completed, total) => {
      if (completed === total || completed % 100 === 0) {
        console.error(`[wikidata] Link check progress: ${completed}/${total}`);
      }
    },
  });

  let existingApps: ExistingAppRecord[] = [];
  let reservedSlugs = new Set<string>();
  let firestoreConnected = false;
  let firestoreNote: string | null = null;

  if (cli.apply) {
    const snapshot = await loadExistingFirestoreState(getAdminDb());
    existingApps = snapshot.apps;
    reservedSlugs = snapshot.reservedSlugs;
    firestoreConnected = true;
  } else if (canAttemptFirestoreRead()) {
    try {
      const snapshot = await loadExistingFirestoreState(getAdminDb());
      existingApps = snapshot.apps;
      reservedSlugs = snapshot.reservedSlugs;
      firestoreConnected = true;
    } catch (error) {
      firestoreNote = `Could not read Firestore in dry-run mode: ${error instanceof Error ? error.message : String(error)}`;
      console.error(`[wikidata] Warning: ${firestoreNote}`);
    }
  } else {
    firestoreNote =
      "No Firebase credentials or project ID configured; Firestore overlap could not be measured.";
    console.error(`[wikidata] Note: ${firestoreNote}`);
  }

  const plan = planWikidataMatches(linkResult.verified, existingApps, {
    reservedSlugs,
    approveMatches,
  });

  const enrichmentsByTier = {
    tier1: plan.enrichments.filter((e) => e.tier.startsWith("tier1_")).length,
    tier2: plan.enrichments.filter((e) => e.tier.startsWith("tier2_")).length,
    tier3NameAndDev: plan.enrichments.filter(
      (e) => e.tier === "tier3_name_and_developer",
    ).length,
    manualApproved: plan.enrichments.filter((e) => e.tier === "manual_approved")
      .length,
  };

  const report = {
    mode: cli.apply ? "apply" : "dry-run",
    batchId,
    generatedAt: new Date().toISOString(),
    firestoreConnected,
    firestoreNote,
    existingAppsCount: existingApps.length,
    summary: {
      rawSparqlItems: rawItems.length,
      eligibleMetadataCount: eligibleCandidates.length,
      rejectedMetadataCount: rejectedMetadata.length,
      verifiedLinkCandidatesCount: linkResult.verified.length,
      excludedBrokenOrUnverifiedCount: linkResult.excluded.length,
      linkCheckStats: {
        totalChecked: linkResult.stats.totalChecked,
        passed: linkResult.stats.passed,
        confirmedBroken404Or410: linkResult.stats.confirmedBroken404Or410,
        confirmedBrokenOther: linkResult.stats.confirmedBrokenOther,
        transientOrRateLimited: linkResult.stats.transientOrRateLimited,
        excludedCandidatesNoWorkingIcon:
          linkResult.stats.excludedCandidatesNoWorkingIcon,
        excludedCandidatesNoWorkingStore:
          linkResult.stats.excludedCandidatesNoWorkingStore,
        droppedIosLinks: linkResult.stats.droppedIosLinks,
        droppedAndroidLinks: linkResult.stats.droppedAndroidLinks,
        droppedWebsites: linkResult.stats.droppedWebsites,
        droppedRepos: linkResult.stats.droppedRepos,
      },
      createsCount: plan.creates.length,
      enrichmentsCount: plan.enrichments.length,
      enrichmentsByTier,
      alreadyCompleteCount: plan.alreadyComplete.length,
      manualReviewMatchesCount: plan.manualReviewMatches.length,
      ambiguousMatchesCount: plan.ambiguousMatches.length,
    },
    creates: plan.creates.map((c) => ({
      docId: c.docId,
      slug: c.slug,
      qid: c.candidate.qid,
      name: c.candidate.name,
      category: c.candidate.category,
      platforms: Object.keys(c.candidate.platforms),
      isOpenSource: c.candidate.isOpenSource,
      license: c.candidate.license,
      developer: c.candidate.developer,
      websiteUrl: c.candidate.websiteUrl,
      repoUrl: c.candidate.repoUrl,
      iconUrl: c.candidate.iconUrl,
      overrideReason: c.overrideReason,
    })),
    enrichments: plan.enrichments.map((e) => ({
      tier: e.tier,
      existingAppId: e.existingApp.id,
      existingSlug: e.existingApp.slug,
      existingName: e.existingApp.name,
      existingPlatforms: Object.keys(e.existingApp.platforms),
      wikidataQid: e.candidate.qid,
      wikidataName: e.candidate.name,
      wikidataDeveloper: e.candidate.developer,
      addedPlatforms: e.addedPlatforms,
      platformsToAdd: e.platformsToAdd,
    })),
    alreadyComplete: plan.alreadyComplete.map((a) => ({
      tier: a.tier,
      existingAppId: a.existingApp.id,
      existingSlug: a.existingApp.slug,
      existingName: a.existingApp.name,
      wikidataQid: a.candidate.qid,
      wikidataName: a.candidate.name,
    })),
    manualReviewMatches: plan.manualReviewMatches,
    ambiguousMatches: plan.ambiguousMatches,
    rejectedMetadata,
    excludedBrokenLinks: linkResult.excluded,
    linkCheckDroppedDetails: linkResult.stats.droppedDetails,
  };

  await mkdir(".local", { recursive: true });
  const outputPath = cli.apply
    ? `.local/wikidata-production-${batchId}-${Date.now()}.json`
    : cli.reportPath;

  if (cli.apply) {
    const result = await applyWikidataPlan(getAdminDb(), plan, batchId);
    const applyReport = {
      ...report,
      result,
      completedAt: new Date().toISOString(),
    };
    await writeFile(outputPath, `${JSON.stringify(applyReport, null, 2)}\n`, {
      flag: "wx",
    });
    console.log(JSON.stringify({ summary: report.summary, result, outputPath }, null, 2));
    return;
  }

  await writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(
    JSON.stringify(
      {
        mode: report.mode,
        batchId: report.batchId,
        firestoreConnected: report.firestoreConnected,
        firestoreNote: report.firestoreNote,
        existingAppsCount: report.existingAppsCount,
        reportPath: outputPath,
        summary: report.summary,
        sampleCreates: report.creates.slice(0, 10),
        enrichments: report.enrichments,
        manualReviewMatches: report.manualReviewMatches,
        ambiguousMatches: report.ambiguousMatches,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
