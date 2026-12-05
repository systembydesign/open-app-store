import { createGuardedFetch } from "./guarded-fetch";
import {
  assertSafeResolvedUrl,
  defaultDnsLookup,
  PwaParserError,
  type DnsLookupFn,
} from "./ssrf";

export const DEFAULT_TIMEOUT_MS = 8_000;
export const DEFAULT_MAX_REDIRECTS = 5;
export const DEFAULT_MAX_HTML_BYTES = 512 * 1024; // 512 KB
export const DEFAULT_MAX_MANIFEST_BYTES = 512 * 1024; // 512 KB

export const DEFAULT_USER_AGENT =
  "OpenAppStoreBot/1.0 (+https://github.com/systembydesign/open-app-store)";

export type FetchFn = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxRedirects?: number;
  sameOriginRedirectsOnly?: boolean;
  maxBytes?: number;
  accept?: string;
  userAgent?: string;
  fetchFn?: FetchFn;
  lookupFn?: DnsLookupFn;
}

export interface SafeFetchResult {
  url: string;
  status: number;
  contentType: string;
  body: string;
  bytes: Uint8Array;
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

async function readBytesWithLimit(
  response: Response,
  maxBytes: number,
): Promise<Uint8Array> {
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      try {
        await response.body?.cancel();
      } catch {
        // Ignore cancellation errors.
      }
      throw new PwaParserError(
        "TOO_LARGE",
        `Response exceeded the ${maxBytes}-byte safety limit.`,
      );
    }
  }

  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > maxBytes) {
      throw new PwaParserError(
        "TOO_LARGE",
        `Response exceeded the ${maxBytes}-byte safety limit.`,
      );
    }
    return bytes;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      if (!value) {
        continue;
      }
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new PwaParserError(
          "TOO_LARGE",
          `Response exceeded the ${maxBytes}-byte safety limit.`,
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return combined;
}

export async function safeFetchText(
  rawUrl: string,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResult> {
  if (options.fetchFn) {
    return fetchFollowingRedirects(rawUrl, options, options.fetchFn);
  }
  const guarded = createGuardedFetch(options.lookupFn ?? defaultDnsLookup);
  try {
    return await fetchFollowingRedirects(rawUrl, options, guarded.fetch);
  } finally {
    await guarded.close();
  }
}

/** Errors from the connection itself carry internal detail; only ours pass through. */
function connectionError(error: unknown, timeoutMessage: string): PwaParserError {
  if (error instanceof PwaParserError) {
    return error;
  }
  if (error instanceof Error) {
    if (error.cause instanceof PwaParserError) {
      return error.cause;
    }
    if (error.name === "AbortError") {
      return new PwaParserError("TIMEOUT", timeoutMessage);
    }
  }
  return new PwaParserError("NETWORK_ERROR", "Could not fetch the target URL.");
}

async function fetchFollowingRedirects(
  rawUrl: string,
  options: SafeFetchOptions,
  fetchFn: FetchFn,
): Promise<SafeFetchResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_HTML_BYTES;
  const lookupFn: DnsLookupFn = options.lookupFn ?? defaultDnsLookup;
  const accept =
    options.accept ?? "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5";
  const userAgent = options.userAgent ?? DEFAULT_USER_AGENT;

  let currentUrl = (await assertSafeResolvedUrl(rawUrl, lookupFn)).toString();
  const initialOrigin = new URL(currentUrl).origin;

  for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response: Response;
    try {
      response = await fetchFn(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          Accept: accept,
          "User-Agent": userAgent,
        },
      });
    } catch (error) {
      clearTimeout(timer);
      throw connectionError(error, `Request to ${currentUrl} timed out after ${timeoutMs}ms.`);
    }

    if (REDIRECT_STATUSES.has(response.status)) {
      clearTimeout(timer);
      const location = response.headers.get("location");
      try {
        await response.body?.cancel();
      } catch {
        // Ignore cancellation errors.
      }
      if (!location) {
        throw new PwaParserError(
          "HTTP_ERROR",
          `Received redirect (${response.status}) without a Location header.`,
          response.status,
        );
      }
      if (redirectCount >= maxRedirects) {
        throw new PwaParserError(
          "TOO_MANY_REDIRECTS",
          `Exceeded maximum of ${maxRedirects} redirects.`,
        );
      }
      let nextUrl: string;
      try {
        nextUrl = new URL(location, currentUrl).toString();
      } catch {
        throw new PwaParserError(
          "INVALID_URL",
          `Invalid redirect target "${location}".`,
        );
      }
      if (options.sameOriginRedirectsOnly && new URL(nextUrl).origin !== initialOrigin) {
        throw new PwaParserError(
          "CROSS_ORIGIN_REDIRECT",
          "The requested URL redirects to a different origin.",
        );
      }
      currentUrl = (await assertSafeResolvedUrl(nextUrl, lookupFn)).toString();
      continue;
    }

    if (response.status < 200 || response.status >= 300) {
      clearTimeout(timer);
      try {
        await response.body?.cancel();
      } catch {
        // Ignore cancellation errors.
      }
      throw new PwaParserError(
        "HTTP_ERROR",
        `Target URL responded with HTTP ${response.status}.`,
        response.status,
      );
    }

    try {
      const bytes = await readBytesWithLimit(response, maxBytes);
      return {
        url: currentUrl,
        status: response.status,
        contentType: response.headers.get("content-type") ?? "",
        body: new TextDecoder("utf-8", { fatal: false }).decode(bytes),
        bytes,
      };
    } catch (error) {
      throw connectionError(error, `Reading response from ${currentUrl} timed out after ${timeoutMs}ms.`);
    } finally {
      clearTimeout(timer);
    }
  }

  throw new PwaParserError(
    "TOO_MANY_REDIRECTS",
    `Exceeded maximum of ${maxRedirects} redirects.`,
  );
}
