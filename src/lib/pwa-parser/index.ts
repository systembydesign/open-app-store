import {
  extractHtmlMetadata,
  generateSlug,
  mapSuggestedCategory,
  mergePwaMetadata,
  normalizeHexColor,
  parseWebManifestJson,
  resolveSafeHttpUrl,
  selectBestIconUrl,
  type ExtractedHtmlMetadata,
  type ParsedPwaMetadata,
  type ParsedWebManifest,
} from "./extract";
import {
  DEFAULT_MAX_HTML_BYTES,
  DEFAULT_MAX_MANIFEST_BYTES,
  DEFAULT_MAX_REDIRECTS,
  DEFAULT_TIMEOUT_MS,
  safeFetchText,
  type FetchFn,
} from "./fetch";
import {
  assertSafeResolvedUrl,
  isBlockedHostname,
  isPrivateOrReservedIp,
  isPrivateOrReservedIpv4,
  isPrivateOrReservedIpv6,
  PwaParserError,
  validateTargetUrl,
  type DnsLookupAddress,
  type DnsLookupFn,
} from "./ssrf";
export { checkPwaApp, type PwaCheckResult, type PwaCheckOptions } from "./check";

export interface ParsePwaOptions {
  timeoutMs?: number;
  maxRedirects?: number;
  maxHtmlBytes?: number;
  maxManifestBytes?: number;
  fetchFn?: FetchFn;
  lookupFn?: DnsLookupFn;
}

export async function parsePwaMetadata(
  rawUrl: string,
  options: ParsePwaOptions = {},
): Promise<ParsedPwaMetadata> {
  const warnings: string[] = [];

  const htmlResponse = await safeFetchText(rawUrl, {
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    maxRedirects: options.maxRedirects ?? DEFAULT_MAX_REDIRECTS,
    maxBytes: options.maxHtmlBytes ?? DEFAULT_MAX_HTML_BYTES,
    accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
    fetchFn: options.fetchFn,
    lookupFn: options.lookupFn,
  });

  const htmlMeta = extractHtmlMetadata(htmlResponse.body);

  let manifest: ParsedWebManifest | null = null;
  let manifestUrl: string | null = null;

  if (htmlMeta.manifestHref) {
    const resolvedManifestUrl = resolveSafeHttpUrl(
      htmlMeta.manifestHref,
      htmlResponse.url,
    );
    if (!resolvedManifestUrl) {
      warnings.push("Ignored invalid manifest link in HTML.");
    } else {
      try {
        const manifestResponse = await safeFetchText(resolvedManifestUrl, {
          timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
          maxRedirects: options.maxRedirects ?? DEFAULT_MAX_REDIRECTS,
          maxBytes: options.maxManifestBytes ?? DEFAULT_MAX_MANIFEST_BYTES,
          accept: "application/manifest+json,application/json;q=0.9,*/*;q=0.5",
          fetchFn: options.fetchFn,
          lookupFn: options.lookupFn,
        });
        manifestUrl = manifestResponse.url;
        const parsedManifest = parseWebManifestJson(manifestResponse.body);
        if (parsedManifest) {
          manifest = parsedManifest;
        } else {
          warnings.push(
            "Web manifest was fetched but did not contain valid JSON; fell back to HTML metadata.",
          );
        }
      } catch (error) {
        const reason =
          error instanceof PwaParserError ? error.message : "unknown fetch error";
        warnings.push(
          `Could not fetch web manifest (${reason}); fell back to Open Graph and HTML metadata.`,
        );
      }
    }
  } else {
    warnings.push(
      "No <link rel=\"manifest\"> found on page; extracted metadata from Open Graph and HTML tags.",
    );
  }

  return mergePwaMetadata({
    finalUrl: htmlResponse.url,
    htmlMeta,
    manifest,
    manifestUrl,
    warnings,
  });
}

export {
  assertSafeResolvedUrl,
  DEFAULT_MAX_HTML_BYTES,
  DEFAULT_MAX_MANIFEST_BYTES,
  DEFAULT_MAX_REDIRECTS,
  DEFAULT_TIMEOUT_MS,
  extractHtmlMetadata,
  generateSlug,
  isBlockedHostname,
  isPrivateOrReservedIp,
  isPrivateOrReservedIpv4,
  isPrivateOrReservedIpv6,
  mapSuggestedCategory,
  mergePwaMetadata,
  normalizeHexColor,
  parseWebManifestJson,
  PwaParserError,
  resolveSafeHttpUrl,
  safeFetchText,
  selectBestIconUrl,
  validateTargetUrl,
  type DnsLookupAddress,
  type DnsLookupFn,
  type ExtractedHtmlMetadata,
  type FetchFn,
  type ParsedPwaMetadata,
  type ParsedWebManifest,
};
