import type {
  DiscoveredCandidate,
  NormalizedCandidate,
  SeedSourceName,
} from "./types";

const TRACKING_QUERY_PARAMS = new Set([
  "ref",
  "ref_src",
  "ref_url",
  "fbclid",
  "gclid",
  "dclid",
  "gbraid",
  "wbraid",
  "msclkid",
  "mc_cid",
  "mc_eid",
  "igshid",
  "si",
  "spm",
  "from",
  "source",
  "via",
  "mkt_tok",
  "_hsenc",
  "_hsmi",
]);

function isTrackingParam(name: string): boolean {
  const lower = name.toLowerCase();
  return lower.startsWith("utm_") || TRACKING_QUERY_PARAMS.has(lower);
}

/**
 * Canonicalizes an HTTP(S) app URL so duplicates across directories collapse
 * to the exact same key:
 * - Requires http: or https:
 * - Lowercases protocol and hostname
 * - Strips leading `www.`
 * - Drops default ports (:80 for http, :443 for https)
 * - Strips hash fragment
 * - Strips tracking query parameters (utm_*, ref, fbclid, gclid, etc.) and sorts remaining params
 * - Normalizes trailing slash (strips trailing slashes on both root and subpaths)
 */
export function normalizeAppUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }

  if (!parsed.hostname) {
    return null;
  }

  const protocol = parsed.protocol.toLowerCase();
  let hostname = parsed.hostname.toLowerCase();
  if (hostname.startsWith("www.") && hostname.length > 4) {
    hostname = hostname.slice(4);
  }

  const isDefaultPort =
    (protocol === "https:" && parsed.port === "443") ||
    (protocol === "http:" && parsed.port === "80");
  const port = parsed.port && !isDefaultPort ? `:${parsed.port}` : "";

  // Collapse multiple consecutive slashes and strip trailing slash
  let pathname = parsed.pathname.replace(/\/{2,}/g, "/");
  if (pathname.length > 1 && pathname.endsWith("/")) {
    pathname = pathname.slice(0, -1);
  }
  if (pathname === "/") {
    pathname = "";
  }

  // Filter tracking parameters and sort remaining parameters deterministically
  const keptParams: Array<[string, string]> = [];
  for (const [key, value] of parsed.searchParams.entries()) {
    if (!isTrackingParam(key)) {
      keptParams.push([key, value]);
    }
  }
  keptParams.sort(([aKey, aVal], [bKey, bVal]) =>
    aKey === bKey ? aVal.localeCompare(bVal) : aKey.localeCompare(bKey),
  );

  const searchParams = new URLSearchParams();
  for (const [key, value] of keptParams) {
    searchParams.append(key, value);
  }
  const search = searchParams.toString();

  return `${protocol}//${hostname}${port}${pathname}${search ? `?${search}` : ""}`;
}

/**
 * Deduplicates candidate URLs across all sources by canonical URL while
 * preserving discovery order and tracking all sources that listed each app.
 */
export function deduplicateCandidates(
  candidates: readonly DiscoveredCandidate[],
): NormalizedCandidate[] {
  const byCanonical = new Map<
    string,
    { rawUrls: Set<string>; sources: Set<SeedSourceName> }
  >();

  for (const candidate of candidates) {
    const canonicalUrl = normalizeAppUrl(candidate.rawUrl);
    if (!canonicalUrl) {
      continue;
    }

    let entry = byCanonical.get(canonicalUrl);
    if (!entry) {
      entry = {
        rawUrls: new Set<string>(),
        sources: new Set<SeedSourceName>(),
      };
      byCanonical.set(canonicalUrl, entry);
    }
    entry.rawUrls.add(candidate.rawUrl.trim());
    entry.sources.add(candidate.source);
  }

  return Array.from(byCanonical.entries()).map(([canonicalUrl, entry]) => ({
    canonicalUrl,
    rawUrls: Array.from(entry.rawUrls),
    sources: Array.from(entry.sources),
  }));
}
