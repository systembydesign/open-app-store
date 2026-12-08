export const DEFAULT_SITE_URL = "https://open-app-store.web.app";

/**
 * Returns the canonical public origin for Open App Store without a trailing slash.
 * Reads `NEXT_PUBLIC_SITE_URL` when valid, otherwise falls back to production.
 */
export function getSiteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) {
    return DEFAULT_SITE_URL;
  }

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return DEFAULT_SITE_URL;
    }
    return parsed.origin;
  } catch {
    return DEFAULT_SITE_URL;
  }
}

export function getSiteUrlObject(): URL {
  return new URL(getSiteUrl());
}

/**
 * Resolves a route path or relative asset path against the canonical site origin.
 */
export function toAbsoluteUrl(pathOrUrl: string, siteUrl = getSiteUrl()): string {
  if (pathOrUrl.startsWith("https://") || pathOrUrl.startsWith("http://")) {
    return pathOrUrl;
  }
  const normalizedPath = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return `${siteUrl}${normalizedPath}`;
}

/**
 * Returns true if the value is an http(s) or root-relative URL pointing to a
 * non-SVG image suitable for Open Graph and Twitter preview cards.
 */
export function isRasterImageUrl(value: unknown): value is string {
  if (typeof value !== "string") {
    return false;
  }
  const trimmed = value.trim();
  if (
    !trimmed ||
    trimmed.startsWith("data:image/svg+xml") ||
    !(
      trimmed.startsWith("https://") ||
      trimmed.startsWith("http://") ||
      trimmed.startsWith("/")
    )
  ) {
    return false;
  }

  try {
    const parsed = new URL(trimmed, DEFAULT_SITE_URL);
    return !parsed.pathname.toLowerCase().endsWith(".svg");
  } catch {
    return false;
  }
}
