import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { z } from "zod";
import { normalizePlatforms } from "@/lib/apps/content";
import { assertProductionTarget } from "@/lib/fdroid/production";
import {
  COLLECTIONS,
  wikidataAttributionSchema,
  type AppPlatforms,
  type WikidataAttribution,
} from "@/types";
import {
  buildSubmissionInputFromCandidate,
  WIKIDATA_IMPORTED_FROM,
  WIKIDATA_OWNER_ID,
} from "./metadata";
import {
  type ExistingAppRecord,
  type MatchingPlan,
} from "./matching";

export { assertProductionTarget };

export const approveMatchesSchema = z.record(
  z.string().regex(/^Q\d+$/, "Approved match keys must be Wikidata QIDs (e.g. Q12345)."),
  z.string().trim().min(1),
);

export interface ExistingFirestoreSnapshot {
  apps: ExistingAppRecord[];
  reservedSlugs: Set<string>;
}

export interface WikidataApplyResult {
  batchId: string;
  created: number;
  enriched: number;
  alreadyComplete: number;
  skippedConflicts: number;
  createdIds: string[];
  enrichedIds: string[];
}

export async function loadExistingFirestoreState(
  db: Firestore,
): Promise<ExistingFirestoreSnapshot> {
  const [appsSnap, slugsSnap] = await Promise.all([
    db.collection(COLLECTIONS.APPS).get(),
    db.collection(COLLECTIONS.SLUGS).get(),
  ]);

  const apps: ExistingAppRecord[] = appsSnap.docs.map((doc) => {
    const data = doc.data() as Record<string, unknown>;
    const fdroidRaw =
      data.fdroid && typeof data.fdroid === "object"
        ? (data.fdroid as Record<string, unknown>)
        : null;
    const wikidataParsed = wikidataAttributionSchema.safeParse(data.wikidata);

    return {
      id: doc.id,
      slug: typeof data.slug === "string" ? data.slug : doc.id,
      name: typeof data.name === "string" ? data.name : "",
      platforms: normalizePlatforms(data.platforms),
      websiteUrl: typeof data.websiteUrl === "string" ? data.websiteUrl : null,
      repoUrl: typeof data.repoUrl === "string" ? data.repoUrl : null,
      ownerVerifiedDomain:
        typeof data.ownerVerifiedDomain === "string"
          ? data.ownerVerifiedDomain
          : null,
      fdroid: fdroidRaw
        ? {
            packageId:
              typeof fdroidRaw.packageId === "string"
                ? fdroidRaw.packageId
                : undefined,
            sourceUrl:
              typeof fdroidRaw.sourceUrl === "string"
                ? fdroidRaw.sourceUrl
                : undefined,
            developer:
              typeof fdroidRaw.developer === "string"
                ? fdroidRaw.developer
                : null,
          }
        : null,
      wikidata: wikidataParsed.success ? wikidataParsed.data : null,
    };
  });

  const reservedSlugs = new Set<string>(slugsSnap.docs.map((doc) => doc.id));
  for (const app of apps) {
    if (app.slug) reservedSlugs.add(app.slug);
  }

  return { apps, reservedSlugs };
}

function buildNewWikidataAppPayload(
  slug: string,
  candidate: MatchingPlan["creates"][number]["candidate"],
  batchId: string,
  now: Timestamp,
) {
  const submission = buildSubmissionInputFromCandidate(candidate, slug);
  const addedPlatforms = Object.keys(submission.platforms) as Array<
    keyof AppPlatforms
  >;
  const wikidata: WikidataAttribution = {
    qid: candidate.qid,
    sourceUrl: candidate.sourceUrl,
    developer: candidate.developer,
    mode: "imported",
    addedPlatforms,
    batchId,
  };
  wikidataAttributionSchema.parse(wikidata);

  return {
    ...submission,
    status: "approved" as const,
    moderationNote: null,
    featured: false,
    ownerId: WIKIDATA_OWNER_ID,
    ratingAvg: 0,
    ratingCount: 0,
    importedFrom: WIKIDATA_IMPORTED_FROM,
    wikidata,
    ownerVerifiedAt: null,
    ownerVerifiedDomain: null,
    createdAt: now,
    updatedAt: now,
  };
}

/**
 * Executes planned creates and platform-only enrichments in per-app Firestore
 * transactions. Never overwrites existing platform links or listing metadata.
 */
export async function applyWikidataPlan(
  db: Firestore,
  plan: MatchingPlan,
  batchId: string,
): Promise<WikidataApplyResult> {
  let created = 0;
  let enriched = 0;
  let alreadyComplete = plan.alreadyComplete.length;
  let skippedConflicts = 0;
  const createdIds: string[] = [];
  const enrichedIds: string[] = [];

  for (const action of plan.enrichments) {
    const appRef = db.collection(COLLECTIONS.APPS).doc(action.existingApp.id);
    const outcome = await db.runTransaction(async (tx) => {
      const snap = await tx.get(appRef);
      if (!snap.exists) {
        return "missing" as const;
      }
      const data = (snap.data() ?? {}) as Record<string, unknown>;
      const existingPlatforms = normalizePlatforms(data.platforms);
      const updatePayload: Record<string, unknown> = {};
      const actuallyAdded: Array<"ios" | "android"> = [];

      if (action.platformsToAdd.ios && !existingPlatforms.ios) {
        updatePayload["platforms.ios"] = action.platformsToAdd.ios;
        actuallyAdded.push("ios");
      }
      if (action.platformsToAdd.android && !existingPlatforms.android) {
        updatePayload["platforms.android"] = action.platformsToAdd.android;
        actuallyAdded.push("android");
      }

      if (actuallyAdded.length === 0) {
        return "already_complete" as const;
      }

      const existingWikidata = wikidataAttributionSchema.safeParse(data.wikidata);
      if (!existingWikidata.success) {
        const attribution: WikidataAttribution = {
          qid: action.candidate.qid,
          sourceUrl: action.candidate.sourceUrl,
          developer: action.candidate.developer,
          mode: "enriched",
          addedPlatforms: actuallyAdded,
          batchId,
        };
        wikidataAttributionSchema.parse(attribution);
        updatePayload.wikidata = attribution;
      } else if (existingWikidata.data.qid === action.candidate.qid) {
        const mergedPlatforms = Array.from(
          new Set([...existingWikidata.data.addedPlatforms, ...actuallyAdded]),
        );
        updatePayload.wikidata = {
          ...existingWikidata.data,
          addedPlatforms: mergedPlatforms,
        };
      }

      updatePayload.updatedAt = Timestamp.now();
      tx.update(appRef, updatePayload);
      return "enriched" as const;
    });

    if (outcome === "enriched") {
      enriched += 1;
      enrichedIds.push(action.existingApp.id);
    } else if (outcome === "already_complete") {
      alreadyComplete += 1;
    } else {
      skippedConflicts += 1;
    }
  }

  for (const action of plan.creates) {
    const docRef = db.collection(COLLECTIONS.APPS).doc(action.docId);
    const slugRef = db.collection(COLLECTIONS.SLUGS).doc(action.slug);
    const now = Timestamp.now();
    const payload = buildNewWikidataAppPayload(
      action.slug,
      action.candidate,
      batchId,
      now,
    );

    try {
      const outcome = await db.runTransaction(async (tx) => {
        const [appSnap, slugSnap] = await Promise.all([
          tx.get(docRef),
          tx.get(slugRef),
        ]);
        if (appSnap.exists || slugSnap.exists) {
          return "conflict" as const;
        }
        tx.create(docRef, payload);
        tx.create(slugRef, { appId: action.docId });
        return "created" as const;
      });
      if (outcome === "created") {
        created += 1;
        createdIds.push(action.docId);
      } else {
        skippedConflicts += 1;
      }
    } catch (error) {
      const current = await docRef.get();
      if (!current.exists) throw error;
      skippedConflicts += 1;
    }
  }

  return {
    batchId,
    created,
    enriched,
    alreadyComplete,
    skippedConflicts,
    createdIds,
    enrichedIds,
  };
}
