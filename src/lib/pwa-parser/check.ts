import { extractHtmlMetadata, parseWebManifestJson, resolveSafeHttpUrl, type ExtractedHtmlMetadata } from "./extract";
import { DEFAULT_MAX_HTML_BYTES, safeFetchText, type FetchFn } from "./fetch";
import { scanHtml } from "./html-scan";
import { PwaParserError, type DnsLookupFn } from "./ssrf";

export interface PwaCheckResult {
  checkedAt: string;
  passed: boolean;
  checks: Array<{ code: string; status: "pass" | "warning" | "block"; message: string }>;
}

export interface PwaCheckOptions {
  fetchFn?: FetchFn;
  lookupFn?: DnsLookupFn;
  timeoutMs?: number;
}

function add(checks: PwaCheckResult["checks"], code: string, status: "pass" | "warning" | "block", message: string) {
  checks.push({ code, status, message });
}

const PLACEHOLDER_PHRASE = /coming soon|under construction|your app here|todo:|lorem ipsum|welcome to next\.js|create next app/;

function evaluatePlaceholder(html: string, metadata: ExtractedHtmlMetadata): string | null {
  const visible = scanHtml(html).text.replace(/&nbsp;|&#160;/gi, " ")
    .replace(/\s+/g, " ").trim().toLowerCase();
  const titleText = (metadata.title ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  const description = (metadata.description ?? metadata.ogDescription ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  const combined = `${titleText} ${visible}`.trim();

  if (PLACEHOLDER_PHRASE.test(titleText) || (visible.length < 200 && PLACEHOLDER_PHRASE.test(combined))) {
    return "Page looks like an unfinished placeholder (found placeholder or template text) rather than a usable app. Publish usable app content at the start page before requesting approval.";
  }

  if (visible.length >= 24) return null;

  const hasAppShellScript = /<script\b/i.test(html) && (titleText.length >= 2 || description.length >= 10);
  const hasMetadataDescription = description.length >= 16 && !PLACEHOLDER_PHRASE.test(description);
  const hasCompactLocalizedText = /[^\x00-\x7f]/.test(visible) && visible.length >= 10;

  if (hasAppShellScript || hasMetadataDescription || hasCompactLocalizedText) {
    return null;
  }

  return "Page looks like an unfinished placeholder (little or no usable app content was found) rather than a usable app. Publish usable app content at the start page before requesting approval.";
}

function hasSupportedImageSignature(bytes: Uint8Array, contentType: string): boolean {
  const type = contentType.split(";")[0]?.trim().toLowerCase();
  if (type === "image/png") return bytes.length >= 24 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 && bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52 && readU32(bytes, 16) >= 192 && readU32(bytes, 20) >= 192;
  if (type === "image/jpeg" || type === "image/jpg") return jpegDimensions(bytes);
  if (type === "image/webp") return webpDimensions(bytes);
  return false;
}

function readU32(bytes: Uint8Array, offset: number): number {
  return (((bytes[offset] ?? 0) * 0x1000000) + ((bytes[offset + 1] ?? 0) << 16) + ((bytes[offset + 2] ?? 0) << 8) + (bytes[offset + 3] ?? 0)) >>> 0;
}

function jpegDimensions(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) { offset += 1; continue; }
    const marker = bytes[offset + 1] ?? 0;
    const length = ((bytes[offset + 2] ?? 0) << 8) | (bytes[offset + 3] ?? 0);
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      const height = ((bytes[offset + 5] ?? 0) << 8) | (bytes[offset + 6] ?? 0);
      const width = ((bytes[offset + 7] ?? 0) << 8) | (bytes[offset + 8] ?? 0);
      return width >= 192 && height >= 192;
    }
    if (length < 2) return false;
    offset += length + 2;
  }
  return false;
}

function webpDimensions(bytes: Uint8Array): boolean {
  if (bytes.length < 30 || String.fromCharCode(...bytes.slice(0, 4)) !== "RIFF" || String.fromCharCode(...bytes.slice(8, 12)) !== "WEBP") return false;
  const chunk = String.fromCharCode(...bytes.slice(12, 16));
  if (chunk === "VP8X") return 1 + (bytes[24] ?? 0) + ((bytes[25] ?? 0) << 8) + ((bytes[26] ?? 0) << 16) >= 192 && 1 + (bytes[27] ?? 0) + ((bytes[28] ?? 0) << 8) + ((bytes[29] ?? 0) << 16) >= 192;
  return false;
}

const MAX_ICON_CHECKS = 8;
const MAX_ICON_CANDIDATES = 50;
const MAX_ICON_TOTAL_MS = 10_000;

async function checkIcon(url: string, options: PwaCheckOptions, timeoutMs: number): Promise<boolean> {
  const response = await safeFetchText(url, {
    timeoutMs,
    maxRedirects: 3,
    maxBytes: 1024 * 1024,
    accept: "image/png,image/jpeg,image/webp,image/avif,image/gif,*/*;q=0.1",
    fetchFn: options.fetchFn,
    lookupFn: options.lookupFn,
  });
  return response.status >= 200 && response.status < 300 && new URL(response.url).protocol === "https:" && hasSupportedImageSignature(response.bytes, response.contentType);
}

export async function checkPwaApp(rawUrl: string, options: PwaCheckOptions = {}): Promise<PwaCheckResult> {
  const checks: PwaCheckResult["checks"] = [];
  const result = (passed: boolean): PwaCheckResult => ({ checkedAt: new Date().toISOString(), passed, checks });
  let input: URL;
  try { input = new URL(rawUrl); } catch { add(checks, "https", "block", "App URL is invalid."); return result(false); }
  if (input.protocol !== "https:") { add(checks, "https", "block", "App URL must use HTTPS."); return result(false); }

  let page;
  try {
    page = await safeFetchText(input.toString(), { timeoutMs: options.timeoutMs ?? 5000, maxBytes: DEFAULT_MAX_HTML_BYTES, accept: "text/html,application/xhtml+xml,*/*;q=0.2", sameOriginRedirectsOnly: true, fetchFn: options.fetchFn, lookupFn: options.lookupFn });
  } catch (error) {
    if (error instanceof PwaParserError && error.code === "CROSS_ORIGIN_REDIRECT") {
      add(checks, "app-origin", "block", "App URL redirects to a different origin; submit the destination URL directly.");
      return result(false);
    }
    if (error instanceof PwaParserError && error.code === "TOO_LARGE") {
      add(checks, "app-page", "block", `App page HTML is larger than the ${DEFAULT_MAX_HTML_BYTES / 1024} KB limit.`);
      return result(false);
    }
    const code = error instanceof PwaParserError && error.code === "TIMEOUT" ? "timeout" : "reachable";
    add(checks, code, "block", code === "timeout" ? "App page did not respond before the check timed out." : "App page could not be reached safely over HTTPS.");
    return result(false);
  }
  if (page.status < 200 || page.status >= 300) {
    add(checks, "reachable", "block", "App page returned an unsuccessful HTTP status.");
    return result(false);
  }
  const pageUrl = new URL(page.url);
  if (pageUrl.protocol !== "https:") { add(checks, "https", "block", "App page redirected away from HTTPS."); return result(false); }
  add(checks, "https", "pass", "App page is reachable over HTTPS.");
  const html = page.body;
  const contentType = page.contentType.toLowerCase();
  if (!contentType.includes("html") && !/<html\b|<!doctype\s+html/i.test(html)) {
    add(checks, "app-page", "block", "URL did not return an HTML app page.");
    return result(false);
  }
  const metadata = extractHtmlMetadata(html);
  const placeholderReason = evaluatePlaceholder(html, metadata);
  if (placeholderReason) add(checks, "app-page", "block", placeholderReason);
  else add(checks, "app-page", "pass", "Page has app-like content.");

  if (!metadata.manifestHref) { add(checks, "manifest", "block", "No web app manifest link was found."); return result(false); }
  const manifestUrl = resolveSafeHttpUrl(metadata.manifestHref, page.url);
  if (!manifestUrl) { add(checks, "manifest", "block", "Manifest link is not a valid HTTP(S) URL."); return result(false); }
  let manifestResponse;
  try {
    manifestResponse = await safeFetchText(manifestUrl, { timeoutMs: options.timeoutMs ?? 5000, maxRedirects: 3, maxBytes: 512 * 1024, accept: "application/manifest+json,application/json,*/*;q=0.1", fetchFn: options.fetchFn, lookupFn: options.lookupFn });
  } catch {
    add(checks, "manifest", "block", "Manifest could not be fetched safely.");
    return result(false);
  }
  if (manifestResponse.status < 200 || manifestResponse.status >= 300) {
    add(checks, "manifest", "block", "Manifest returned an unsuccessful HTTP status.");
    return result(false);
  }
  if (new URL(manifestResponse.url).protocol !== "https:") {
    add(checks, "manifest", "block", "Manifest must remain on HTTPS after redirects.");
    return result(false);
  }
  if (manifestResponse.contentType.toLowerCase().includes("text/html") || manifestResponse.body.trimStart().startsWith("<")) {
    add(checks, "manifest", "block", "Manifest URL returned HTML instead of a web app manifest.");
    return result(false);
  }
  const manifest = parseWebManifestJson(manifestResponse.body);
  if (!manifest) { add(checks, "manifest", "block", "Manifest is not valid JSON in the expected object format."); return result(false); }
  if (!manifest.name && !manifest.short_name) add(checks, "name", "block", "Manifest needs a name or short_name.");
  else add(checks, "name", "pass", "Manifest contains an app name.");
  let startUrl: URL | null = null;
  try { if (manifest.start_url) startUrl = new URL(manifest.start_url, manifestResponse.url); } catch { /* reported below */ }
  if (!startUrl || startUrl.origin !== pageUrl.origin || (startUrl.protocol !== "https:" && startUrl.protocol !== "http:")) add(checks, "start-url", "block", "Manifest start_url must resolve to the app's origin.");
  else add(checks, "start-url", "pass", "Manifest start_url stays on the app's origin.");
  if (["standalone", "fullscreen", "minimal-ui", "window-controls-overlay"].includes(manifest.display ?? "")) add(checks, "display", "pass", "Manifest uses an install-friendly display mode.");
  else add(checks, "display", "block", "Manifest display must use standalone, fullscreen, minimal-ui, or window-controls-overlay.");

  const suitable = (manifest.icons ?? []).filter((icon) => {
    const dims = icon.sizes?.toLowerCase() === "any" ? [512] : [...(icon.sizes ?? "").matchAll(/(\d{1,5})x(\d{1,5})/gi)].map((m) => Math.min(Number(m[1]), Number(m[2])));
    return dims.some((dim) => dim >= 192) && !icon.purpose?.toLowerCase().includes("monochrome");
  });
  const perIconTimeout = typeof options.timeoutMs === "number" && Number.isFinite(options.timeoutMs) && options.timeoutMs > 0 ? options.timeoutMs : 5000;
  const iconDeadline = Date.now() + (options.timeoutMs !== undefined ? perIconTimeout * 2 : MAX_ICON_TOTAL_MS);
  let checkedIcons = 0;
  let workingIcon = false;
  // Security: bound icon candidates and cumulative fetch time so manifests with
  // hundreds of slow or unreachable icon entries cannot stall moderation requests.
  for (const icon of suitable.slice(0, MAX_ICON_CANDIDATES)) {
    const remainingMs = iconDeadline - Date.now();
    if (checkedIcons >= MAX_ICON_CHECKS || remainingMs <= 0) break;
    const url = resolveSafeHttpUrl(icon.src, manifestResponse.url);
    if (!url) continue;
    checkedIcons += 1;
    try { if (await checkIcon(url, options, Math.min(perIconTimeout, remainingMs))) { workingIcon = true; break; } } catch { /* do not expose target URLs or network errors */ }
  }
  if (workingIcon) add(checks, "icon", "pass", "At least one declared 192px-or-larger raster app icon is reachable over HTTPS and valid.");
  else add(checks, "icon", "block", "No working raster app icon of at least 192px was found in the manifest.");

  if (/serviceWorker\s*\.\s*register\s*\(/i.test(html)) add(checks, "service-worker", "pass", "Page includes a service worker registration signal.");
  else add(checks, "service-worker", "warning", "No service worker registration signal was found in the page HTML; runtime registration may not be detectable.");
  return result(!checks.some((check) => check.status === "block"));
}
