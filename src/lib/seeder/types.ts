import type { AppSubmissionInput } from "@/types";

export const SEED_SOURCES = [
  "pwa-directory",
  "pwastore",
  "openappstore",
] as const;

export type SeedSourceName = (typeof SEED_SOURCES)[number];

export type SeedSourceFilter = SeedSourceName | "all";

export const SYSTEM_SEEDER_OWNER_ID = "system-seeder" as const;

export interface DiscoveredCandidate {
  rawUrl: string;
  source: SeedSourceName;
}

export interface NormalizedCandidate {
  canonicalUrl: string;
  rawUrls: string[];
  sources: SeedSourceName[];
}

export interface SourceHarvestResult {
  source: SeedSourceName;
  urls: string[];
  warnings: string[];
}

export type SkipReason =
  | "http_error"
  | "timeout"
  | "ssrf_blocked"
  | "network_error"
  | "missing_metadata"
  | "invalid_schema";

export interface SkippedCandidate {
  canonicalUrl: string;
  sources: SeedSourceName[];
  reason: SkipReason;
  detail: string;
}

export interface SeededAppDocumentData extends AppSubmissionInput {
  status: "approved";
  moderationNote: null;
  featured: false;
  ownerId: typeof SYSTEM_SEEDER_OWNER_ID;
  ratingAvg: number;
  ratingCount: number;
  importedFrom: string;
}

export interface EnrichedCandidate {
  canonicalUrl: string;
  sources: SeedSourceName[];
  app: SeededAppDocumentData;
  warnings: string[];
}

export interface EnrichmentResult {
  enriched: EnrichedCandidate[];
  skipped: SkippedCandidate[];
}

export type WriteAction =
  | "created"
  | "updated"
  | "unchanged"
  | "preserved_curated"
  | "dry_run";

export interface WriteItemResult {
  canonicalUrl: string;
  slug: string;
  docId: string | null;
  action: WriteAction;
  reason?: string;
}

export interface SeedWriteSummary {
  created: number;
  updated: number;
  unchanged: number;
  preservedCurated: number;
  results: WriteItemResult[];
}

export interface SeedCliOptions {
  dryRun: boolean;
  limit: number | null;
  source: SeedSourceFilter;
  concurrency: number;
}

export interface SeedImportSummary {
  options: SeedCliOptions;
  discoveredBySource: Record<SeedSourceName, number>;
  sourceWarnings: Array<{ source: SeedSourceName; message: string }>;
  totalDiscovered: number;
  deduplicatedCount: number;
  processedCount: number;
  enrichedCount: number;
  skippedCount: number;
  skippedByReason: Record<SkipReason, number>;
  skippedSamples: SkippedCandidate[];
  written: {
    created: number;
    updated: number;
    unchanged: number;
    preservedCurated: number;
  };
  enrichedApps: Array<{
    slug: string;
    name: string;
    url: string;
    category: string;
    sources: SeedSourceName[];
  }>;
}
