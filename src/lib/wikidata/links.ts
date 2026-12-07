import { createGuardedFetch } from "@/lib/pwa-parser/guarded-fetch";
import {
  assertSafeResolvedUrl,
  defaultDnsLookup,
  PwaParserError,
  type DnsLookupFn,
} from "@/lib/pwa-parser/ssrf";
import type { WikidataCandidate } from "./metadata";
import type { WikidataFetchFn } from "./sparql";

export type LinkKind = "icon" | "ios" | "android" | "website" | "repo";

export type LinkOutcomeStatus = "ok" | "confirmed_broken" | "transient";

export interface LinkCheckResult {
  status: LinkOutcomeStatus;
  finalUrl: string | null;
  statusCode: number | null;
  contentType: string | null;
  reason: string;
}

export interface LinkCheckerOptions {
  concurrency?: number;
  timeoutMs?: number;
  maxRetries?: number;
  maxRedirects?: number;
  userAgent?: string;
  fetchFn?: WikidataFetchFn;
  lookupFn?: DnsLookupFn;
  sleepFn?: (ms: number) => Promise<void>;
  onProgress?: (completed: number, total: number) => void;
}

export interface LinkCheckFailureDetail {
  qid: string;
  name: string;
  kind: LinkKind;
  url: string;
  outcome: "confirmed_broken" | "transient";
  statusCode: number | null;
  reason: string;
}

export interface LinkCheckStats {
  totalChecked: number;
  passed: number;
  confirmedBroken404Or410: number;
  confirmedBrokenOther: number;
  transientOrRateLimited: number;
  excludedCandidatesNoWorkingIcon: number;
  excludedCandidatesNoWorkingStore: number;
  droppedIosLinks: number;
  droppedAndroidLinks: number;
  droppedWebsites: number;
  droppedRepos: number;
  droppedDetails: LinkCheckFailureDetail[];
}

export interface LinkFilterResult {
  verified: WikidataCandidate[];
  excluded: Array<{ qid: string; name: string; reason: string }>;
  stats: LinkCheckStats;
}

const DEFAULT_USER_AGENT =
  "OpenAppStoreWikidataImporter/1.0 (+https://github.com/systembydesign/open-app-store)";
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseRetryAfterMs(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const seconds = Number(headerValue.trim());
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(10_000, Math.round(seconds * 1000));
  }
  return null;
}

function isRedirectStatus(status: number): boolean {
  return REDIRECT_STATUSES.has(status);
}

function isTransientStatus(status: number): boolean {
  return status === 429 || (status >= 500 && status <= 599);
}

function isConfirmedBrokenStatus(status: number, kind: LinkKind): boolean {
  if (status === 404 || status === 410) return true;
  if (kind === "icon" && status >= 400 && status < 500 && status !== 429) {
    return true;
  }
  if (
    (kind === "website" || kind === "repo") &&
    status >= 400 &&
    status < 500 &&
    status !== 429 &&
    status !== 403
  ) {
    return true;
  }
  return false;
}

async function performSingleHttpRequest(
  url: string,
  method: "HEAD" | "GET",
  fetchFn: WikidataFetchFn,
  userAgent: string,
  timeoutMs: number,
): Promise<Response> {
  return fetchFn(url, {
    method,
    redirect: "manual",
    headers: {
      "User-Agent": userAgent,
      ...(method === "GET" ? { Range: "bytes=0-0" } : {}),
    },
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function safeCancelBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Ignore body cancellation errors
  }
}

export async function checkUrlSafetyAndStatus(
  rawUrl: string,
  kind: LinkKind,
  options: {
    fetchFn: WikidataFetchFn;
    lookupFn: DnsLookupFn;
    sleepFn: (ms: number) => Promise<void>;
    userAgent: string;
    timeoutMs: number;
    maxRetries: number;
    maxRedirects: number;
  },
): Promise<LinkCheckResult> {
  // For website URLs stored with http:// on Wikidata, try https:// directly first.
  const initialCandidateUrl =
    kind === "website" && rawUrl.startsWith("http://")
      ? `https://${rawUrl.slice("http://".length)}`
      : rawUrl;

  const attemptUrl = async (startUrl: string): Promise<LinkCheckResult> => {
    let attempt = 0;
    while (true) {
      attempt += 1;
      let currentUrl = startUrl;
      let method: "HEAD" | "GET" = "HEAD";
      let redirectedTooMany = false;
      let lastResponse: Response | null = null;
      let hopError: LinkCheckResult | null = null;

      for (let hop = 0; hop <= options.maxRedirects; hop += 1) {
        let parsed: URL;
        try {
          parsed = await assertSafeResolvedUrl(currentUrl, options.lookupFn);
        } catch (error) {
          const reason =
            error instanceof PwaParserError ? error.message : "SSRF or URL check failed.";
          hopError = {
            status:
              error instanceof PwaParserError && error.code === "NETWORK_ERROR"
                ? "transient"
                : "confirmed_broken",
            finalUrl: null,
            statusCode: null,
            contentType: null,
            reason,
          };
          break;
        }

        if (parsed.protocol !== "https:" && !(kind === "website" && hop === 0)) {
          hopError = {
            status: "confirmed_broken",
            finalUrl: null,
            statusCode: null,
            contentType: null,
            reason: `Non-HTTPS URL rejected: ${parsed.protocol}`,
          };
          break;
        }

        let response: Response;
        try {
          response = await performSingleHttpRequest(
            parsed.href,
            method,
            options.fetchFn,
            options.userAgent,
            options.timeoutMs,
          );
        } catch (error) {
          hopError = {
            status: "transient",
            finalUrl: null,
            statusCode: null,
            contentType: null,
            reason: error instanceof Error ? error.message : "Request failed",
          };
          break;
        }

        if (
          method === "HEAD" &&
          (response.status === 405 ||
            response.status === 501 ||
            (response.status === 403 && kind !== "icon") ||
            (kind === "icon" &&
              response.status >= 200 &&
              response.status < 300 &&
              !response.headers.get("content-type")))
        ) {
          await safeCancelBody(response);
          method = "GET";
          hop -= 1;
          continue;
        }

        if (isRedirectStatus(response.status)) {
          const location = response.headers.get("location");
          await safeCancelBody(response);
          if (!location) {
            hopError = {
              status: "confirmed_broken",
              finalUrl: null,
              statusCode: response.status,
              contentType: null,
              reason: `Redirect HTTP ${response.status} missing Location header`,
            };
            break;
          }
          try {
            currentUrl = new URL(location, parsed.href).href;
          } catch {
            hopError = {
              status: "confirmed_broken",
              finalUrl: null,
              statusCode: response.status,
              contentType: null,
              reason: "Malformed redirect target URL",
            };
            break;
          }
          if (hop === options.maxRedirects) {
            redirectedTooMany = true;
          }
          continue;
        }

        lastResponse = response;
        currentUrl = parsed.href;
        break;
      }

      if (hopError) {
        if (hopError.status === "transient" && attempt <= options.maxRetries) {
          await options.sleepFn(500 * attempt);
          continue;
        }
        return hopError;
      }

      if (redirectedTooMany || !lastResponse) {
        return {
          status: "confirmed_broken",
          finalUrl: null,
          statusCode: null,
          contentType: null,
          reason: "Too many redirects",
        };
      }

      const status = lastResponse.status;
      const contentType = lastResponse.headers.get("content-type");
      await safeCancelBody(lastResponse);

      if (isTransientStatus(status)) {
        if (attempt <= options.maxRetries) {
          const retryAfter =
            parseRetryAfterMs(lastResponse.headers.get("retry-after")) ??
            750 * attempt;
          await options.sleepFn(retryAfter);
          continue;
        }
        return {
          status: "transient",
          finalUrl: null,
          statusCode: status,
          contentType,
          reason: `HTTP ${status}`,
        };
      }

      if (status >= 200 && status < 300) {
        if (!currentUrl.startsWith("https://")) {
          return {
            status: "confirmed_broken",
            finalUrl: null,
            statusCode: status,
            contentType,
            reason: "Final resolved URL is not HTTPS",
          };
        }
        if (kind === "icon") {
          const normalizedType = contentType?.split(";")[0]?.trim().toLowerCase() ?? "";
          if (!normalizedType.startsWith("image/")) {
            return {
              status: "confirmed_broken",
              finalUrl: null,
              statusCode: status,
              contentType,
              reason: `Non-image content-type: ${normalizedType || "missing"}`,
            };
          }
        }
        return {
          status: "ok",
          finalUrl: currentUrl,
          statusCode: status,
          contentType,
          reason: `HTTP ${status}`,
        };
      }

      if (isConfirmedBrokenStatus(status, kind)) {
        return {
          status: "confirmed_broken",
          finalUrl: null,
          statusCode: status,
          contentType,
          reason: `HTTP ${status}`,
        };
      }

      return {
        status: "transient",
        finalUrl: null,
        statusCode: status,
        contentType,
        reason: `Unverified HTTP ${status}`,
      };
    }
  };

  const primary = await attemptUrl(initialCandidateUrl);
  if (
    primary.status !== "ok" &&
    kind === "website" &&
    rawUrl.startsWith("http://") &&
    initialCandidateUrl !== rawUrl
  ) {
    // Fall back to checking the original http:// URL in case it redirects to https://www...
    return attemptUrl(rawUrl);
  }
  return primary;
}

export async function filterBrokenLinks(
  candidates: readonly WikidataCandidate[],
  options: LinkCheckerOptions = {},
): Promise<LinkFilterResult> {
  const concurrency = Math.max(1, Math.min(5, options.concurrency ?? 5));
  const timeoutMs = options.timeoutMs ?? 10_000;
  const maxRetries = options.maxRetries ?? 2;
  const maxRedirects = options.maxRedirects ?? 5;
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;
  const lookupFn = options.lookupFn ?? defaultDnsLookup;
  const sleepFn = options.sleepFn ?? defaultSleep;

  const guarded = options.fetchFn ? null : createGuardedFetch(lookupFn);
  const fetchFn: WikidataFetchFn = options.fetchFn ?? guarded!.fetch;

  const cache = new Map<string, Promise<LinkCheckResult>>();
  const checkCached = (url: string, kind: LinkKind): Promise<LinkCheckResult> => {
    const key = `${kind}:${url}`;
    let pending = cache.get(key);
    if (!pending) {
      pending = checkUrlSafetyAndStatus(url, kind, {
        fetchFn,
        lookupFn,
        sleepFn,
        userAgent,
        timeoutMs,
        maxRetries,
        maxRedirects,
      });
      cache.set(key, pending);
    }
    return pending;
  };

  const stats: LinkCheckStats = {
    totalChecked: 0,
    passed: 0,
    confirmedBroken404Or410: 0,
    confirmedBrokenOther: 0,
    transientOrRateLimited: 0,
    excludedCandidatesNoWorkingIcon: 0,
    excludedCandidatesNoWorkingStore: 0,
    droppedIosLinks: 0,
    droppedAndroidLinks: 0,
    droppedWebsites: 0,
    droppedRepos: 0,
    droppedDetails: [],
  };

  function recordOutcome(
    candidate: WikidataCandidate,
    kind: LinkKind,
    url: string,
    result: LinkCheckResult,
  ) {
    stats.totalChecked += 1;
    if (result.status === "ok") {
      stats.passed += 1;
      return;
    }
    if (result.status === "confirmed_broken") {
      if (result.statusCode === 404 || result.statusCode === 410) {
        stats.confirmedBroken404Or410 += 1;
      } else {
        stats.confirmedBrokenOther += 1;
      }
    } else {
      stats.transientOrRateLimited += 1;
    }
    stats.droppedDetails.push({
      qid: candidate.qid,
      name: candidate.name,
      kind,
      url,
      outcome: result.status,
      statusCode: result.statusCode,
      reason: result.reason,
    });
  }

  const outcomes = new Array<
    | { kind: "verified"; candidate: WikidataCandidate }
    | { kind: "excluded"; qid: string; name: string; reason: string }
  >(candidates.length);

  let nextIndex = 0;
  let completedCount = 0;

  async function processCandidate(candidate: WikidataCandidate) {
    const iconResult = await checkCached(candidate.iconUrl, "icon");
    recordOutcome(candidate, "icon", candidate.iconUrl, iconResult);
    if (iconResult.status !== "ok") {
      stats.excludedCandidatesNoWorkingIcon += 1;
      return {
        kind: "excluded" as const,
        qid: candidate.qid,
        name: candidate.name,
        reason: `icon_${iconResult.status}:${iconResult.reason}`,
      };
    }

    const nextPlatforms: WikidataCandidate["platforms"] = {};
    if (candidate.platforms.ios) {
      const iosResult = await checkCached(candidate.platforms.ios.url, "ios");
      recordOutcome(candidate, "ios", candidate.platforms.ios.url, iosResult);
      if (iosResult.status === "ok") {
        nextPlatforms.ios = candidate.platforms.ios;
      } else {
        stats.droppedIosLinks += 1;
      }
    }
    if (candidate.platforms.android) {
      const androidResult = await checkCached(
        candidate.platforms.android.url,
        "android",
      );
      recordOutcome(
        candidate,
        "android",
        candidate.platforms.android.url,
        androidResult,
      );
      if (androidResult.status === "ok") {
        nextPlatforms.android = candidate.platforms.android;
      } else {
        stats.droppedAndroidLinks += 1;
      }
    }

    if (!nextPlatforms.ios && !nextPlatforms.android) {
      stats.excludedCandidatesNoWorkingStore += 1;
      return {
        kind: "excluded" as const,
        qid: candidate.qid,
        name: candidate.name,
        reason: "no_working_store_link",
      };
    }

    let nextWebsiteUrl = candidate.websiteUrl;
    if (candidate.websiteUrl) {
      const webResult = await checkCached(candidate.websiteUrl, "website");
      recordOutcome(candidate, "website", candidate.websiteUrl, webResult);
      if (webResult.status === "ok" && webResult.finalUrl) {
        nextWebsiteUrl = webResult.finalUrl;
      } else {
        nextWebsiteUrl = null;
        stats.droppedWebsites += 1;
      }
    }

    let nextRepoUrl = candidate.repoUrl;
    let nextIsOpenSource = candidate.isOpenSource;
    let nextLicense = candidate.license;
    if (candidate.repoUrl) {
      const repoResult = await checkCached(candidate.repoUrl, "repo");
      recordOutcome(candidate, "repo", candidate.repoUrl, repoResult);
      if (repoResult.status === "ok") {
        nextRepoUrl = candidate.repoUrl;
      } else {
        nextRepoUrl = null;
        nextIsOpenSource = false;
        nextLicense = null;
        stats.droppedRepos += 1;
      }
    }

    return {
      kind: "verified" as const,
      candidate: {
        ...candidate,
        platforms: nextPlatforms,
        websiteUrl: nextWebsiteUrl,
        repoUrl: nextRepoUrl,
        isOpenSource: nextIsOpenSource,
        license: nextLicense,
      },
    };
  }

  try {
    async function worker() {
      while (nextIndex < candidates.length) {
        const current = nextIndex;
        nextIndex += 1;
        const candidate = candidates[current];
        if (!candidate) continue;
        outcomes[current] = await processCandidate(candidate);
        completedCount += 1;
        options.onProgress?.(completedCount, candidates.length);
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(concurrency, candidates.length) }, () =>
        worker(),
      ),
    );
  } finally {
    guarded?.close();
  }

  const verified: WikidataCandidate[] = [];
  const excluded: Array<{ qid: string; name: string; reason: string }> = [];
  for (const item of outcomes) {
    if (!item) continue;
    if (item.kind === "verified") {
      verified.push(item.candidate);
    } else {
      excluded.push({ qid: item.qid, name: item.name, reason: item.reason });
    }
  }

  return { verified, excluded, stats };
}
