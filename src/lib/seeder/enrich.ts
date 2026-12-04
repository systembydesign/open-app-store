import {
  DEFAULT_TIMEOUT_MS,
  generateSlug,
  parsePwaMetadata,
  PwaParserError,
  type DnsLookupFn,
  type FetchFn,
  type ParsedPwaMetadata,
} from "@/lib/pwa-parser";
import { appSubmissionSchema } from "@/types";
import { normalizeAppUrl } from "./normalize";
import {
  SYSTEM_SEEDER_OWNER_ID,
  type EnrichedCandidate,
  type EnrichmentResult,
  type NormalizedCandidate,
  type SeededAppDocumentData,
  type SkipReason,
  type SkippedCandidate,
} from "./types";

export interface EnrichOptions {
  concurrency?: number;
  timeoutMs?: number;
  fetchFn?: FetchFn;
  lookupFn?: DnsLookupFn;
  parseFn?: (rawUrl: string) => Promise<ParsedPwaMetadata>;
}

function truncateText(value: string, maxLen: number): string {
  const cleaned = value.replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLen) {
    return cleaned;
  }
  return cleaned.slice(0, maxLen).trim();
}

function buildValidSlug(meta: ParsedPwaMetadata, canonicalUrl: string): string {
  const candidates = [meta.suggestedSlug, generateSlug(meta.name)];
  try {
    const hostname = new URL(canonicalUrl).hostname.replace(/^www\./, "");
    candidates.push(generateSlug(hostname.replace(/\./g, "-")));
  } catch {
    // Ignore invalid URL
  }

  for (const candidate of candidates) {
    const slug = candidate
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/-{2,}/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80)
      .replace(/-+$/g, "");
    if (slug.length >= 2 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      return slug;
    }
  }

  return "pwa-app";
}

function isValidHttpUrl(value: string | null | undefined): value is string {
  if (!value) {
    return false;
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 2048) {
    return false;
  }
  return trimmed.startsWith("https://") || trimmed.startsWith("http://");
}

function classifyParserError(error: unknown): {
  reason: SkipReason;
  detail: string;
} {
  if (error instanceof PwaParserError) {
    switch (error.code) {
      case "HTTP_ERROR":
        return { reason: "http_error", detail: error.message };
      case "TIMEOUT":
        return { reason: "timeout", detail: error.message };
      case "SSRF_BLOCKED":
      case "INVALID_URL":
        return { reason: "ssrf_blocked", detail: error.message };
      case "NETWORK_ERROR":
      case "TOO_MANY_REDIRECTS":
      case "TOO_LARGE":
      default:
        return { reason: "network_error", detail: error.message };
    }
  }

  return {
    reason: "network_error",
    detail: error instanceof Error ? error.message : String(error),
  };
}

/**
 * Maps ParsedPwaMetadata into a validated SeededAppDocumentData payload that
 * conforms to both `appSubmissionSchema` and `firebase/firestore.rules`.
 */
export function buildSeededAppDocument(
  candidate: NormalizedCandidate,
  meta: ParsedPwaMetadata,
): { ok: true; app: SeededAppDocumentData } | { ok: false; reason: SkipReason; detail: string } {
  const name = truncateText(meta.name, 80);
  if (!name) {
    return {
      ok: false,
      reason: "missing_metadata",
      detail: "Missing usable app name.",
    };
  }

  if (!isValidHttpUrl(meta.iconUrl)) {
    return {
      ok: false,
      reason: "missing_metadata",
      detail: "Missing usable HTTP(S) app icon URL.",
    };
  }

  const pwaUrl = isValidHttpUrl(meta.canonicalUrl)
    ? normalizeAppUrl(meta.canonicalUrl) ?? meta.canonicalUrl
    : candidate.canonicalUrl;

  const tagline = truncateText(
    meta.tagline || meta.description || `${name} — Progressive Web App`,
    160,
  );
  const description = truncateText(meta.description || tagline, 8000);
  const slug = buildValidSlug(meta, pwaUrl);

  const screenshots = meta.screenshots
    .filter((url) => isValidHttpUrl(url))
    .slice(0, 12);

  const pwaPlatform: SeededAppDocumentData["platforms"]["pwa"] = {
    url: pwaUrl,
    ...(isValidHttpUrl(meta.manifestUrl) ? { manifestUrl: meta.manifestUrl } : {}),
    ...(meta.offlineCapable ? { offlineCapable: true } : {}),
  };

  const importedFrom = truncateText(candidate.sources.join(","), 120) || "seeder";

  const submissionCandidate = {
    slug,
    name,
    tagline,
    description,
    iconUrl: meta.iconUrl,
    screenshots,
    platforms: {
      pwa: pwaPlatform,
    },
    websiteUrl: null,
    category: meta.suggestedCategory,
    pricing: "unknown" as const,
    isOpenSource: false,
    repoUrl: null,
    license: null,
    themeColor: meta.themeColor ?? null,
    importedFrom,
  };

  const parsed = appSubmissionSchema.safeParse(submissionCandidate);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      reason: "invalid_schema",
      detail: firstIssue
        ? `${firstIssue.path.join(".")}: ${firstIssue.message}`
        : "Payload failed appSubmissionSchema validation.",
    };
  }

  return {
    ok: true,
    app: {
      ...parsed.data,
      status: "approved",
      moderationNote: null,
      featured: false,
      ownerId: SYSTEM_SEEDER_OWNER_ID,
      ratingAvg: 0,
      ratingCount: 0,
      importedFrom,
    },
  };
}

export async function enrichCandidates(
  candidates: readonly NormalizedCandidate[],
  options: EnrichOptions = {},
): Promise<EnrichmentResult> {
  const concurrency = Math.max(
    1,
    Math.min(10, Math.floor(options.concurrency ?? 4)),
  );
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const parseFn =
    options.parseFn ??
    ((rawUrl: string) =>
      parsePwaMetadata(rawUrl, {
        timeoutMs,
        fetchFn: options.fetchFn,
        lookupFn: options.lookupFn,
      }));

  const outcomes = new Array<
    | { kind: "enriched"; value: EnrichedCandidate }
    | { kind: "skipped"; value: SkippedCandidate }
  >(candidates.length);

  let nextIndex = 0;

  async function worker(): Promise<void> {
    while (nextIndex < candidates.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      const candidate = candidates[currentIndex];
      if (!candidate) {
        continue;
      }

      try {
        const meta = await parseFn(candidate.canonicalUrl);
        const mapped = buildSeededAppDocument(candidate, meta);
        if (!mapped.ok) {
          outcomes[currentIndex] = {
            kind: "skipped",
            value: {
              canonicalUrl: candidate.canonicalUrl,
              sources: candidate.sources,
              reason: mapped.reason,
              detail: mapped.detail,
            },
          };
          continue;
        }

        outcomes[currentIndex] = {
          kind: "enriched",
          value: {
            canonicalUrl: candidate.canonicalUrl,
            sources: candidate.sources,
            app: mapped.app,
            warnings: meta.warnings,
          },
        };
      } catch (error) {
        const { reason, detail } = classifyParserError(error);
        outcomes[currentIndex] = {
          kind: "skipped",
          value: {
            canonicalUrl: candidate.canonicalUrl,
            sources: candidate.sources,
            reason,
            detail,
          },
        };
      }
    }
  }

  const workers = Array.from(
    { length: Math.min(concurrency, candidates.length) },
    () => worker(),
  );
  await Promise.all(workers);

  const enriched: EnrichedCandidate[] = [];
  const skipped: SkippedCandidate[] = [];
  for (const outcome of outcomes) {
    if (!outcome) {
      continue;
    }
    if (outcome.kind === "enriched") {
      enriched.push(outcome.value);
    } else {
      skipped.push(outcome.value);
    }
  }

  return { enriched, skipped };
}
