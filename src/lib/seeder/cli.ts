import type { DnsLookupFn, FetchFn, ParsedPwaMetadata } from "@/lib/pwa-parser";
import { enrichCandidates } from "./enrich";
import { deduplicateCandidates } from "./normalize";
import { harvestAllSources } from "./sources";
import {
  SEED_SOURCES,
  type SeedCliOptions,
  type SeedImportSummary,
  type SeedSourceFilter,
  type SeedSourceName,
  type SkipReason,
} from "./types";
import {
  createFirestoreAdminAdapter,
  seedAppsToStore,
  type SeederStoreAdapter,
} from "./writer";

export const DEFAULT_CONCURRENCY = 4;
export const MIN_CONCURRENCY = 1;
export const MAX_CONCURRENCY = 10;

export class SeedCliHelpError extends Error {
  constructor() {
    super(SEED_CLI_HELP_TEXT);
    this.name = "SeedCliHelpError";
  }
}

export const SEED_CLI_HELP_TEXT = `Usage: npm run seed:import -- [options]

Options:
  --dry-run                    Run harvesting and enrichment without writing to Firestore
  --limit <n>                  Cap the number of deduplicated candidate URLs processed
  --source <name>              Directory source: pwa-directory | pwastore | openappstore | all (default: all)
  --concurrency <n>            Concurrent network fetches, 1..10 (default: 4)
  -h, --help                   Show this help message
`;

function parsePositiveInt(raw: string, flagName: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new Error(`Invalid value for ${flagName}: "${raw}". Expected a positive integer.`);
  }
  const value = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error(`Invalid value for ${flagName}: "${raw}". Expected a positive integer.`);
  }
  return value;
}

function isValidSourceFilter(value: string): value is SeedSourceFilter {
  return (
    value === "all" || (SEED_SOURCES as readonly string[]).includes(value)
  );
}

export function parseSeedCliArgs(argv: readonly string[]): SeedCliOptions {
  let dryRun = false;
  let limit: number | null = null;
  let source: SeedSourceFilter = "all";
  let concurrency = DEFAULT_CONCURRENCY;

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token || token === "--") {
      continue;
    }

    if (token === "--help" || token === "-h") {
      throw new SeedCliHelpError();
    }

    if (token === "--dry-run") {
      dryRun = true;
      continue;
    }

    if (token === "--limit" || token.startsWith("--limit=")) {
      const value = token.startsWith("--limit=")
        ? token.slice("--limit=".length)
        : argv[++i];
      if (!value) {
        throw new Error("Missing value for --limit.");
      }
      limit = parsePositiveInt(value, "--limit");
      continue;
    }

    if (token === "--source" || token.startsWith("--source=")) {
      const value = token.startsWith("--source=")
        ? token.slice("--source=".length)
        : argv[++i];
      if (!value) {
        throw new Error("Missing value for --source.");
      }
      if (!isValidSourceFilter(value)) {
        throw new Error(
          `Invalid value for --source: "${value}". Expected one of: all, ${SEED_SOURCES.join(", ")}.`,
        );
      }
      source = value;
      continue;
    }

    if (token === "--concurrency" || token.startsWith("--concurrency=")) {
      const value = token.startsWith("--concurrency=")
        ? token.slice("--concurrency=".length)
        : argv[++i];
      if (!value) {
        throw new Error("Missing value for --concurrency.");
      }
      const parsed = parsePositiveInt(value, "--concurrency");
      if (parsed < MIN_CONCURRENCY || parsed > MAX_CONCURRENCY) {
        throw new Error(
          `Invalid value for --concurrency: ${parsed}. Expected an integer between ${MIN_CONCURRENCY} and ${MAX_CONCURRENCY}.`,
        );
      }
      concurrency = parsed;
      continue;
    }

    throw new Error(`Unknown CLI option: "${token}". Use --help to see supported options.`);
  }

  return {
    dryRun,
    limit,
    source,
    concurrency,
  };
}

export interface RunSeedImportDeps {
  fetchFn?: FetchFn;
  lookupFn?: DnsLookupFn;
  parseFn?: (rawUrl: string) => Promise<ParsedPwaMetadata>;
  storeAdapter?: SeederStoreAdapter;
  timeoutMs?: number;
}

export async function runSeedImport(
  options: SeedCliOptions,
  deps: RunSeedImportDeps = {},
): Promise<SeedImportSummary> {
  const activeSources: SeedSourceName[] =
    options.source === "all" ? [...SEED_SOURCES] : [options.source];

  const maxPerSource =
    options.limit !== null ? Math.max(options.limit * 2, 10) : undefined;

  const harvest = await harvestAllSources(activeSources, {
    fetchFn: deps.fetchFn,
    lookupFn: deps.lookupFn,
    timeoutMs: deps.timeoutMs,
    concurrency: options.concurrency,
    maxPerSource,
  });

  const deduplicated = deduplicateCandidates(harvest.candidates);
  const toProcess =
    options.limit !== null ? deduplicated.slice(0, options.limit) : deduplicated;

  const enrichment = await enrichCandidates(toProcess, {
    concurrency: options.concurrency,
    timeoutMs: deps.timeoutMs,
    fetchFn: deps.fetchFn,
    lookupFn: deps.lookupFn,
    parseFn: deps.parseFn,
  });

  const skippedByReason: Record<SkipReason, number> = {
    http_error: 0,
    timeout: 0,
    ssrf_blocked: 0,
    network_error: 0,
    missing_metadata: 0,
    invalid_schema: 0,
  };
  for (const item of enrichment.skipped) {
    skippedByReason[item.reason] += 1;
  }

  let written = {
    created: 0,
    updated: 0,
    unchanged: 0,
    preservedCurated: 0,
  };

  if (!options.dryRun && enrichment.enriched.length > 0) {
    const adapter = deps.storeAdapter ?? createFirestoreAdminAdapter();
    const writeSummary = await seedAppsToStore(enrichment.enriched, adapter);
    written = {
      created: writeSummary.created,
      updated: writeSummary.updated,
      unchanged: writeSummary.unchanged,
      preservedCurated: writeSummary.preservedCurated,
    };
  }

  return {
    options,
    discoveredBySource: harvest.discoveredBySource,
    sourceWarnings: harvest.warnings,
    totalDiscovered: harvest.candidates.length,
    deduplicatedCount: deduplicated.length,
    processedCount: toProcess.length,
    enrichedCount: enrichment.enriched.length,
    skippedCount: enrichment.skipped.length,
    skippedByReason,
    skippedSamples: enrichment.skipped.slice(0, 10),
    written,
    enrichedApps: enrichment.enriched.map((item) => ({
      slug: item.app.slug,
      name: item.app.name,
      url: item.app.platforms.pwa?.url ?? item.canonicalUrl,
      category: item.app.category,
      sources: item.sources,
    })),
  };
}

export function formatSeedSummary(summary: SeedImportSummary): string {
  const lines: string[] = [];

  lines.push("=== Open App Store Catalog Seed Summary ===");
  lines.push(
    `Mode:        ${summary.options.dryRun ? "DRY RUN (no Firestore writes)" : "LIVE WRITE"}`,
  );
  lines.push(`Source:      ${summary.options.source}`);
  lines.push(
    `Limit:       ${summary.options.limit !== null ? String(summary.options.limit) : "none"}`,
  );
  lines.push(`Concurrency: ${summary.options.concurrency}`);
  lines.push("");

  lines.push("Discovered per source:");
  for (const source of SEED_SOURCES) {
    lines.push(`  - ${source.padEnd(14)} ${summary.discoveredBySource[source]}`);
  }
  lines.push(`  Total discovered:  ${summary.totalDiscovered}`);
  lines.push(`  Deduplicated:      ${summary.deduplicatedCount}`);
  lines.push(`  Processed:         ${summary.processedCount}`);
  lines.push("");

  if (summary.sourceWarnings.length > 0) {
    lines.push("Source warnings:");
    for (const warning of summary.sourceWarnings) {
      lines.push(`  ! [${warning.source}] ${warning.message}`);
    }
    lines.push("");
  }

  lines.push("Enrichment:");
  lines.push(`  Enriched (valid):  ${summary.enrichedCount}`);
  lines.push(`  Skipped / dead:    ${summary.skippedCount}`);
  if (summary.skippedCount > 0) {
    const reasons: SkipReason[] = [
      "http_error",
      "timeout",
      "ssrf_blocked",
      "network_error",
      "missing_metadata",
      "invalid_schema",
    ];
    for (const reason of reasons) {
      const count = summary.skippedByReason[reason];
      if (count > 0) {
        lines.push(`    - ${reason.padEnd(18)} ${count}`);
      }
    }
  }
  lines.push("");

  if (summary.skippedSamples.length > 0) {
    lines.push("Skipped details (sample):");
    for (const skipped of summary.skippedSamples) {
      lines.push(
        `  - ${skipped.canonicalUrl} [${skipped.reason}]: ${skipped.detail}`,
      );
    }
    lines.push("");
  }

  if (summary.enrichedApps.length > 0) {
    lines.push(
      `Enriched apps (showing ${Math.min(summary.enrichedApps.length, 15)} of ${summary.enrichedApps.length}):`,
    );
    for (const app of summary.enrichedApps.slice(0, 15)) {
      lines.push(
        `  + ${app.name} (${app.slug}) [${app.category}] -> ${app.url} (via ${app.sources.join(", ")})`,
      );
    }
    lines.push("");
  }

  lines.push("Firestore writes:");
  if (summary.options.dryRun) {
    lines.push("  Skipped (dry-run mode).");
  } else {
    lines.push(`  Created:           ${summary.written.created}`);
    lines.push(`  Updated:           ${summary.written.updated}`);
    lines.push(`  Unchanged:         ${summary.written.unchanged}`);
    lines.push(`  Preserved curated: ${summary.written.preservedCurated}`);
  }

  return lines.join("\n");
}
