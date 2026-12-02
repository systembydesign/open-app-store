import {
  DEFAULT_TIMEOUT_MS,
  safeFetchText,
  type DnsLookupFn,
  type FetchFn,
} from "@/lib/pwa-parser";
import { normalizeAppUrl } from "./normalize";
import {
  SEED_SOURCES,
  type DiscoveredCandidate,
  type SeedSourceName,
  type SourceHarvestResult,
} from "./types";

export const DIRECTORY_MAX_BYTES = 6 * 1024 * 1024; // 6 MB (pwa.directory/directory is ~2.2 MB)
export const DETAIL_PAGE_MAX_BYTES = 2 * 1024 * 1024; // 2 MB
export const DEFAULT_DETAIL_PAGE_LIMIT = 40;

export const SOURCE_URLS: Record<SeedSourceName, string> = {
  "pwa-directory": "https://pwa.directory/directory",
  pwastore: "https://pwastore.io/",
  openappstore: "https://openappstore.openflip.in/",
};

const IGNORED_HOSTS = new Set([
  "schema.org",
  "w3.org",
  "xmlns.com",
  "ogp.me",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "cdn.jsdelivr.net",
  "cdnjs.cloudflare.com",
  "unpkg.com",
  "ajax.googleapis.com",
  "play.google.com",
  "apps.apple.com",
  "itunes.apple.com",
  "drive.google.com",
  "docs.google.com",
  "forms.gle",
  "wa.me",
  "t.me",
  "googletagmanager.com",
  "google-analytics.com",
  "doubleclick.net",
  "sentry.io",
  "plausible.io",
]);

const IGNORED_HOST_SUFFIXES = [
  ".cloudfront.net",
  ".vercel-storage.com",
  ".googleusercontent.com",
  ".gstatic.com",
  ".googleapis.com",
];

const IGNORED_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".svg",
  ".ico",
  ".avif",
  ".bmp",
  ".css",
  ".js",
  ".mjs",
  ".cjs",
  ".map",
  ".woff",
  ".woff2",
  ".ttf",
  ".eot",
  ".otf",
  ".apk",
  ".aab",
  ".ipa",
  ".dmg",
  ".pkg",
  ".exe",
  ".msi",
  ".deb",
  ".rpm",
  ".appimage",
  ".zip",
  ".tar",
  ".gz",
  ".7z",
  ".rar",
  ".pdf",
  ".mp4",
  ".webm",
  ".mp3",
  ".wav",
  ".ogg",
  ".xml",
  ".rss",
  ".atom",
  ".json",
  ".webmanifest",
  ".txt",
]);

function hostMatches(hostname: string, domain: string): boolean {
  const lowerHost = hostname.toLowerCase();
  const lowerDomain = domain.toLowerCase();
  return lowerHost === lowerDomain || lowerHost.endsWith(`.${lowerDomain}`);
}

function isSocialSharePath(hostname: string, pathname: string): boolean {
  const lowerHost = hostname.toLowerCase();
  const lowerPath = pathname.toLowerCase();
  if (
    (lowerHost === "twitter.com" ||
      lowerHost === "www.twitter.com" ||
      lowerHost === "x.com" ||
      lowerHost === "www.x.com") &&
    (lowerPath.startsWith("/intent/") || lowerPath.startsWith("/share"))
  ) {
    return true;
  }
  if (
    (lowerHost === "facebook.com" || lowerHost === "www.facebook.com") &&
    lowerPath.startsWith("/sharer")
  ) {
    return true;
  }
  if (
    (lowerHost === "linkedin.com" || lowerHost === "www.linkedin.com") &&
    lowerPath.startsWith("/sharing")
  ) {
    return true;
  }
  if (
    (lowerHost === "reddit.com" || lowerHost === "www.reddit.com") &&
    lowerPath.startsWith("/submit")
  ) {
    return true;
  }
  return false;
}

/**
 * Returns true if the URL is an internal directory link, CDN/asset URL,
 * social share intent, binary download, or otherwise not an external app URL.
 */
export function isIgnoredCandidateUrl(
  rawUrl: string,
  directoryHosts: readonly string[],
): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return true;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return true;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || !hostname.includes(".")) {
    return true;
  }

  for (const dirHost of directoryHosts) {
    if (hostMatches(hostname, dirHost)) {
      return true;
    }
  }

  if (IGNORED_HOSTS.has(hostname)) {
    return true;
  }

  for (const suffix of IGNORED_HOST_SUFFIXES) {
    if (hostname.endsWith(suffix)) {
      return true;
    }
  }

  if (isSocialSharePath(hostname, parsed.pathname)) {
    return true;
  }

  const lowerPath = parsed.pathname.toLowerCase();
  for (const ext of IGNORED_EXTENSIONS) {
    if (lowerPath.endsWith(ext)) {
      return true;
    }
  }

  return false;
}

function unescapeJsonUrl(raw: string): string {
  return raw
    .replace(/\\u0026/gi, "&")
    .replace(/\\\//g, "/")
    .replace(/&amp;/gi, "&")
    .trim();
}

function extractExternalAnchorLinks(
  html: string,
): Array<{ href: string; text: string }> {
  const results: Array<{ href: string; text: string }> = [];
  const anchorRegex =
    /<a\b[^>]*\bhref\s*=\s*(?:"(https?:\/\/[^"]+)"|'(https?:\/\/[^']+)')[^>]*>([\s\S]*?)<\/a>/gi;

  let match: RegExpExecArray | null;
  while ((match = anchorRegex.exec(html)) !== null) {
    const rawHref = match[1] ?? match[2];
    if (!rawHref) {
      continue;
    }
    const href = unescapeJsonUrl(rawHref);
    const text = (match[3] ?? "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    results.push({ href, text });
  }

  return results;
}

function extractInternalAppPaths(
  html: string,
  baseOrigin: string,
  pathPrefix: string,
): string[] {
  const seen = new Set<string>();
  const escapedOrigin = baseOrigin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escapedPrefix = pathPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // Matches href="/app/slug", href="https://host/app/slug", and JSON "url":"https://host/app/slug"
  const pattern = new RegExp(
    `(?:href\\s*=\\s*["']|\\\\?"url\\\\?"\\s*:\\s*\\\\?")(?:${escapedOrigin})?(${escapedPrefix}[a-zA-Z0-9._-]+)`,
    "gi",
  );

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(html)) !== null) {
    const path = match[1];
    if (path && !seen.has(path)) {
      seen.add(path);
    }
  }

  return Array.from(seen);
}

/**
 * Extracts candidate external app URLs from https://pwa.directory/directory HTML/RSC payload.
 */
export function extractPwaDirectoryUrls(html: string): string[] {
  const directoryHosts = ["pwa.directory", "webapps.directory"];
  const seen = new Set<string>();
  const urls: string[] = [];

  const addCandidate = (raw: string) => {
    const cleaned = unescapeJsonUrl(raw);
    if (isIgnoredCandidateUrl(cleaned, directoryHosts)) {
      return;
    }
    const canonical = normalizeAppUrl(cleaned);
    if (!canonical || seen.has(canonical)) {
      return;
    }
    seen.add(canonical);
    urls.push(cleaned);
  };

  // Next.js RSC payload & JSON-LD fields: "url":"https://..." or \"url\":\"https://...\"
  const jsonUrlRegex =
    /\\?"(?:url|start_url|website|appUrl|launchUrl|pwaUrl|homepage)\\?"\s*:\s*\\?"(https?:\/\/[^"\\]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = jsonUrlRegex.exec(html)) !== null) {
    if (match[1]) {
      addCandidate(match[1]);
    }
  }

  // Fallback: direct external <a href="https://..."> links
  for (const link of extractExternalAnchorLinks(html)) {
    addCandidate(link.href);
  }

  return urls;
}

/**
 * Extracts internal `/app/<slug>` paths from https://pwastore.io/ listing HTML.
 */
export function extractPwaStoreDetailPaths(html: string): string[] {
  return extractInternalAppPaths(html, "https://pwastore.io", "/app/");
}

/**
 * Extracts the external app URL from a https://pwastore.io/app/<slug> detail page.
 */
export function extractPwaStoreAppUrl(detailHtml: string): string | null {
  const directoryHosts = ["pwastore.io"];

  // 1. JSON-LD `sameAs` field (primary source on pwastore.io detail pages)
  const sameAsRegex = /\\?"sameAs\\?"\s*:\s*\\?"(https?:\/\/[^"\\]+)/gi;
  let match: RegExpExecArray | null;
  while ((match = sameAsRegex.exec(detailHtml)) !== null) {
    if (!match[1]) {
      continue;
    }
    const cleaned = unescapeJsonUrl(match[1]);
    if (!isIgnoredCandidateUrl(cleaned, directoryHosts)) {
      return cleaned;
    }
  }

  // 2. Embedded manifestUrl -> derive app origin
  const manifestRegex = /\\?"manifestUrl\\?"\s*:\s*\\?"(https?:\/\/[^"\\]+)/gi;
  while ((match = manifestRegex.exec(detailHtml)) !== null) {
    if (!match[1]) {
      continue;
    }
    try {
      const origin = new URL(unescapeJsonUrl(match[1])).origin;
      if (!isIgnoredCandidateUrl(origin, directoryHosts)) {
        return origin;
      }
    } catch {
      // Ignore invalid URL
    }
  }

  // 3. Fallback: external <a href="https://..."> links
  for (const link of extractExternalAnchorLinks(detailHtml)) {
    if (!isIgnoredCandidateUrl(link.href, directoryHosts)) {
      return link.href;
    }
  }

  return null;
}

/**
 * Extracts internal `/app/<slug>` paths from https://openappstore.openflip.in/ listing HTML.
 */
export function extractOpenAppStoreDetailPaths(html: string): string[] {
  return extractInternalAppPaths(
    html,
    "https://openappstore.openflip.in",
    "/app/",
  );
}

/**
 * Extracts the external website/PWA URL from an https://openappstore.openflip.in/app/<slug> detail page.
 */
export function extractOpenAppStoreAppUrl(detailHtml: string): string | null {
  const directoryHosts = ["openappstore.openflip.in"];
  const links = extractExternalAnchorLinks(detailHtml).filter(
    (link) => !isIgnoredCandidateUrl(link.href, directoryHosts),
  );

  // Prefer explicit Website / Visit / Launch / Open links
  const preferred = links.find((link) =>
    /\b(website|visit|launch|open\s+app|web\s+app|pwa)\b/i.test(link.text),
  );
  if (preferred) {
    return preferred.href;
  }

  return links[0]?.href ?? null;
}

export interface HarvestOptions {
  fetchFn?: FetchFn;
  lookupFn?: DnsLookupFn;
  timeoutMs?: number;
  concurrency?: number;
  maxPerSource?: number;
}

async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const limit = Math.max(1, Math.min(10, Math.floor(concurrency)));
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker(): Promise<void> {
    while (nextIndex < items.length) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      const item = items[currentIndex];
      if (item !== undefined) {
        results[currentIndex] = await worker(item);
      }
    }
  }

  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    () => runWorker(),
  );
  await Promise.all(workers);
  return results;
}

async function harvestDetailBasedSource(params: {
  source: "pwastore" | "openappstore";
  listingUrl: string;
  baseOrigin: string;
  extractPaths: (html: string) => string[];
  extractDetailUrl: (html: string) => string | null;
  options: HarvestOptions;
}): Promise<SourceHarvestResult> {
  const warnings: string[] = [];
  const timeoutMs = params.options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const concurrency = params.options.concurrency ?? 4;
  const maxDetailPages =
    params.options.maxPerSource ?? DEFAULT_DETAIL_PAGE_LIMIT;

  let listingHtml: string;
  try {
    const response = await safeFetchText(params.listingUrl, {
      timeoutMs,
      maxBytes: DIRECTORY_MAX_BYTES,
      fetchFn: params.options.fetchFn,
      lookupFn: params.options.lookupFn,
    });
    listingHtml = response.body;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    warnings.push(`Failed to fetch ${params.listingUrl}: ${message}`);
    return { source: params.source, urls: [], warnings };
  }

  const detailPaths = params.extractPaths(listingHtml).slice(0, maxDetailPages);
  if (detailPaths.length === 0) {
    warnings.push(
      `No app detail links were discovered on ${params.listingUrl}.`,
    );
    return { source: params.source, urls: [], warnings };
  }

  let failedDetailCount = 0;
  const extracted = await mapWithConcurrency(
    detailPaths,
    concurrency,
    async (path) => {
      const detailUrl = new URL(path, params.baseOrigin).toString();
      try {
        const res = await safeFetchText(detailUrl, {
          timeoutMs,
          maxBytes: DETAIL_PAGE_MAX_BYTES,
          fetchFn: params.options.fetchFn,
          lookupFn: params.options.lookupFn,
        });
        return params.extractDetailUrl(res.body);
      } catch {
        failedDetailCount += 1;
        return null;
      }
    },
  );

  if (failedDetailCount > 0) {
    warnings.push(
      `Could not fetch ${failedDetailCount} of ${detailPaths.length} detail pages from ${params.source}.`,
    );
  }

  const urls = extracted.filter((url): url is string => Boolean(url));
  if (urls.length === 0) {
    warnings.push(
      `No external app URLs were extracted from ${params.source} detail pages.`,
    );
  }

  return { source: params.source, urls, warnings };
}

export async function harvestSource(
  source: SeedSourceName,
  options: HarvestOptions = {},
): Promise<SourceHarvestResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  if (source === "pwa-directory") {
    const listingUrl = SOURCE_URLS["pwa-directory"];
    try {
      const response = await safeFetchText(listingUrl, {
        timeoutMs,
        maxBytes: DIRECTORY_MAX_BYTES,
        fetchFn: options.fetchFn,
        lookupFn: options.lookupFn,
      });
      const allUrls = extractPwaDirectoryUrls(response.body);
      const urls = options.maxPerSource
        ? allUrls.slice(0, options.maxPerSource)
        : allUrls;
      const warnings =
        urls.length === 0
          ? [`No external app URLs were extracted from ${listingUrl}.`]
          : [];
      return { source, urls, warnings };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        source,
        urls: [],
        warnings: [`Failed to fetch ${listingUrl}: ${message}`],
      };
    }
  }

  if (source === "pwastore") {
    return harvestDetailBasedSource({
      source: "pwastore",
      listingUrl: SOURCE_URLS.pwastore,
      baseOrigin: "https://pwastore.io",
      extractPaths: extractPwaStoreDetailPaths,
      extractDetailUrl: extractPwaStoreAppUrl,
      options,
    });
  }

  return harvestDetailBasedSource({
    source: "openappstore",
    listingUrl: SOURCE_URLS.openappstore,
    baseOrigin: "https://openappstore.openflip.in",
    extractPaths: extractOpenAppStoreDetailPaths,
    extractDetailUrl: extractOpenAppStoreAppUrl,
    options,
  });
}

export interface HarvestAllResult {
  candidates: DiscoveredCandidate[];
  discoveredBySource: Record<SeedSourceName, number>;
  warnings: Array<{ source: SeedSourceName; message: string }>;
}

export async function harvestAllSources(
  sources: readonly SeedSourceName[],
  options: HarvestOptions = {},
): Promise<HarvestAllResult> {
  const discoveredBySource: Record<SeedSourceName, number> = {
    "pwa-directory": 0,
    pwastore: 0,
    openappstore: 0,
  };
  const warnings: Array<{ source: SeedSourceName; message: string }> = [];
  const candidates: DiscoveredCandidate[] = [];

  const activeSources = sources.filter((source) =>
    (SEED_SOURCES as readonly string[]).includes(source),
  );

  const results = await Promise.all(
    activeSources.map((source) => harvestSource(source, options)),
  );

  for (const result of results) {
    discoveredBySource[result.source] = result.urls.length;
    for (const warning of result.warnings) {
      warnings.push({ source: result.source, message: warning });
    }
    for (const rawUrl of result.urls) {
      candidates.push({ rawUrl, source: result.source });
    }
  }

  return { candidates, discoveredBySource, warnings };
}
