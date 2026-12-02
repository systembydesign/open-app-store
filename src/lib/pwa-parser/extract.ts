import { APP_CATEGORIES, type AppCategory } from "@/types";

export interface HtmlIconCandidate {
  href: string;
  rel: string;
  sizes?: string;
  type?: string;
}

export interface ExtractedHtmlMetadata {
  title: string | null;
  description: string | null;
  themeColor: string | null;
  manifestHref: string | null;
  canonicalHref: string | null;
  ogTitle: string | null;
  ogSiteName: string | null;
  ogDescription: string | null;
  ogImage: string | null;
  ogUrl: string | null;
  twitterTitle: string | null;
  twitterDescription: string | null;
  twitterImage: string | null;
  icons: HtmlIconCandidate[];
  hasServiceWorkerHint: boolean;
}

export interface WebManifestIcon {
  src: string;
  sizes?: string;
  type?: string;
  purpose?: string;
}

export interface WebManifestScreenshot {
  src: string;
  sizes?: string;
  type?: string;
  label?: string;
}

export interface ParsedWebManifest {
  name?: string;
  short_name?: string;
  description?: string;
  start_url?: string;
  display?: string;
  theme_color?: string;
  background_color?: string;
  categories?: string[];
  icons?: WebManifestIcon[];
  screenshots?: WebManifestScreenshot[];
}

export interface ParsedPwaMetadata {
  canonicalUrl: string;
  manifestUrl: string | null;
  name: string;
  suggestedSlug: string;
  tagline: string;
  description: string;
  iconUrl: string | null;
  screenshots: string[];
  themeColor: string | null;
  suggestedCategory: AppCategory;
  offlineCapable: boolean;
  warnings: string[];
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  middot: "·",
  copy: "©",
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (full, entity: string) => {
    if (entity.startsWith("#x") || entity.startsWith("#X")) {
      const codePoint = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : full;
    }
    if (entity.startsWith("#")) {
      const codePoint = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : full;
    }
    return NAMED_ENTITIES[entity.toLowerCase()] ?? full;
  });
}

function cleanText(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const normalized = decodeHtmlEntities(value).replace(/\s+/g, " ").trim();
  return normalized.length > 0 ? normalized : null;
}

function parseAttributes(tagSource: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex =
    /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;

  // Skip the tag name itself (e.g. "<meta" or "<link")
  const firstSpace = tagSource.search(/\s/);
  if (firstSpace === -1) {
    return attrs;
  }
  const body = tagSource.slice(firstSpace);

  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(body)) !== null) {
    const key = match[1]?.toLowerCase();
    if (!key) {
      continue;
    }
    const rawValue = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[key] = decodeHtmlEntities(rawValue).trim();
  }
  return attrs;
}

export function extractHtmlMetadata(html: string): ExtractedHtmlMetadata {
  const result: ExtractedHtmlMetadata = {
    title: null,
    description: null,
    themeColor: null,
    manifestHref: null,
    canonicalHref: null,
    ogTitle: null,
    ogSiteName: null,
    ogDescription: null,
    ogImage: null,
    ogUrl: null,
    twitterTitle: null,
    twitterDescription: null,
    twitterImage: null,
    icons: [],
    hasServiceWorkerHint: /serviceWorker\.register\s*\(/i.test(html),
  };

  // Strip HTML comments before scanning tags
  const withoutComments = html.replace(/<!--[\s\S]*?-->/g, "");

  const titleMatch = withoutComments.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  if (titleMatch?.[1]) {
    result.title = cleanText(titleMatch[1]);
  }

  const metaTags = withoutComments.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of metaTags) {
    const attrs = parseAttributes(tag);
    const content = cleanText(attrs.content);
    if (!content) {
      continue;
    }
    const name = attrs.name?.toLowerCase();
    const property = attrs.property?.toLowerCase();

    if (name === "description" && !result.description) {
      result.description = content;
    } else if (name === "theme-color" && !result.themeColor) {
      result.themeColor = content;
    } else if (property === "og:title" && !result.ogTitle) {
      result.ogTitle = content;
    } else if (property === "og:site_name" && !result.ogSiteName) {
      result.ogSiteName = content;
    } else if (property === "og:description" && !result.ogDescription) {
      result.ogDescription = content;
    } else if (property === "og:image" && !result.ogImage) {
      result.ogImage = content;
    } else if (property === "og:url" && !result.ogUrl) {
      result.ogUrl = content;
    } else if (
      (name === "twitter:title" || property === "twitter:title") &&
      !result.twitterTitle
    ) {
      result.twitterTitle = content;
    } else if (
      (name === "twitter:description" || property === "twitter:description") &&
      !result.twitterDescription
    ) {
      result.twitterDescription = content;
    } else if (
      (name === "twitter:image" || property === "twitter:image") &&
      !result.twitterImage
    ) {
      result.twitterImage = content;
    }
  }

  const linkTags = withoutComments.match(/<link\b[^>]*>/gi) ?? [];
  for (const tag of linkTags) {
    const attrs = parseAttributes(tag);
    const rel = attrs.rel?.toLowerCase() ?? "";
    const href = attrs.href?.trim();
    if (!rel || !href) {
      continue;
    }
    const relTokens = rel.split(/\s+/).filter(Boolean);

    if (relTokens.includes("manifest") && !result.manifestHref) {
      result.manifestHref = href;
    } else if (relTokens.includes("canonical") && !result.canonicalHref) {
      result.canonicalHref = href;
    } else if (
      relTokens.includes("apple-touch-icon") ||
      relTokens.includes("apple-touch-icon-precomposed") ||
      relTokens.includes("icon")
    ) {
      result.icons.push({
        href,
        rel,
        sizes: attrs.sizes,
        type: attrs.type,
      });
    }
  }

  return result;
}

export function parseWebManifestJson(rawJson: string): ParsedWebManifest | null {
  let parsed: unknown;
  try {
    // Strip UTF-8 BOM if present
    const cleaned = rawJson.replace(/^\uFEFF/, "").trim();
    parsed = JSON.parse(cleaned);
  } catch {
    return null;
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }

  const record = parsed as Record<string, unknown>;

  const icons: WebManifestIcon[] = [];
  if (Array.isArray(record.icons)) {
    for (const item of record.icons) {
      if (item && typeof item === "object" && typeof (item as Record<string, unknown>).src === "string") {
        const iconObj = item as Record<string, unknown>;
        icons.push({
          src: String(iconObj.src).trim(),
          sizes: typeof iconObj.sizes === "string" ? iconObj.sizes.trim() : undefined,
          type: typeof iconObj.type === "string" ? iconObj.type.trim() : undefined,
          purpose: typeof iconObj.purpose === "string" ? iconObj.purpose.trim() : undefined,
        });
      }
    }
  }

  const screenshots: WebManifestScreenshot[] = [];
  if (Array.isArray(record.screenshots)) {
    for (const item of record.screenshots) {
      if (item && typeof item === "object" && typeof (item as Record<string, unknown>).src === "string") {
        const shotObj = item as Record<string, unknown>;
        screenshots.push({
          src: String(shotObj.src).trim(),
          sizes: typeof shotObj.sizes === "string" ? shotObj.sizes.trim() : undefined,
          type: typeof shotObj.type === "string" ? shotObj.type.trim() : undefined,
          label: typeof shotObj.label === "string" ? shotObj.label.trim() : undefined,
        });
      }
    }
  }

  const categories = Array.isArray(record.categories)
    ? record.categories
        .filter((cat): cat is string => typeof cat === "string")
        .map((cat) => cat.trim())
        .filter(Boolean)
    : undefined;

  return {
    name: typeof record.name === "string" ? cleanText(record.name) ?? undefined : undefined,
    short_name:
      typeof record.short_name === "string"
        ? cleanText(record.short_name) ?? undefined
        : undefined,
    description:
      typeof record.description === "string"
        ? cleanText(record.description) ?? undefined
        : undefined,
    start_url:
      typeof record.start_url === "string" ? record.start_url.trim() : undefined,
    display:
      typeof record.display === "string"
        ? record.display.trim().toLowerCase()
        : undefined,
    theme_color:
      typeof record.theme_color === "string"
        ? record.theme_color.trim()
        : undefined,
    background_color:
      typeof record.background_color === "string"
        ? record.background_color.trim()
        : undefined,
    categories,
    icons,
    screenshots,
  };
}

export function resolveSafeHttpUrl(
  href: string | null | undefined,
  baseUrl: string,
): string | null {
  if (!href) {
    return null;
  }
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("javascript:")) {
    return null;
  }
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol !== "https:" && resolved.protocol !== "http:") {
      return null;
    }
    const serialized = resolved.toString();
    return serialized.length <= 2048 ? serialized : null;
  } catch {
    return null;
  }
}

export function normalizeHexColor(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  const trimmed = raw.trim();
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  // 8-digit hex (#rrggbbaa) -> strip alpha to #rrggbb
  const hex8 = trimmed.match(/^#([0-9a-fA-F]{6})[0-9a-fA-F]{2}$/);
  if (hex8?.[1]) {
    return `#${hex8[1].toLowerCase()}`;
  }
  // rgb(r, g, b)
  const rgbMatch = trimmed.match(
    /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i,
  );
  if (rgbMatch) {
    const r = Number(rgbMatch[1]);
    const g = Number(rgbMatch[2]);
    const b = Number(rgbMatch[3]);
    if (r <= 255 && g <= 255 && b <= 255) {
      return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
    }
  }
  return null;
}

export function generateSlug(name: string, fallbackUrl?: string): string {
  const fromName = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");

  if (fromName.length >= 2) {
    return fromName;
  }

  if (fallbackUrl) {
    try {
      const host = new URL(fallbackUrl).hostname.replace(/^www\./, "");
      const fromHost = host
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 80)
        .replace(/-+$/g, "");
      if (fromHost.length >= 2) {
        return fromHost;
      }
    } catch {
      // Ignore fallback URL parse errors.
    }
  }

  return "web-app";
}

function parseMaxIconDimension(sizes: string | undefined): number {
  if (!sizes) {
    return 0;
  }
  if (sizes.toLowerCase() === "any") {
    return 512;
  }
  let maxDim = 0;
  const matches = sizes.matchAll(/(\d+)\s*[xX]\s*(\d+)/g);
  for (const match of matches) {
    const w = Number(match[1]);
    const h = Number(match[2]);
    if (Number.isFinite(w) && Number.isFinite(h)) {
      maxDim = Math.max(maxDim, Math.min(w, h));
    }
  }
  return maxDim;
}

function isRasterImageUrlOrType(url: string, type?: string): boolean {
  const lowerType = type?.toLowerCase() ?? "";
  if (lowerType) {
    if (lowerType.includes("svg")) {
      return false;
    }
    return (
      lowerType === "image/png" ||
      lowerType === "image/webp" ||
      lowerType === "image/jpeg" ||
      lowerType === "image/jpg" ||
      lowerType === "image/avif" ||
      lowerType === "image/gif"
    );
  }
  const pathname = url.split("?")[0]?.toLowerCase() ?? "";
  if (pathname.endsWith(".svg")) {
    return false;
  }
  return (
    pathname.endsWith(".png") ||
    pathname.endsWith(".webp") ||
    pathname.endsWith(".jpg") ||
    pathname.endsWith(".jpeg") ||
    pathname.endsWith(".avif") ||
    pathname.endsWith(".gif")
  );
}

interface ScoredIcon {
  url: string;
  score: number;
}

export function selectBestIconUrl(
  manifestIcons: WebManifestIcon[] | undefined,
  manifestBaseUrl: string | null,
  htmlIcons: HtmlIconCandidate[],
  htmlBaseUrl: string,
): string | null {
  const candidates: ScoredIcon[] = [];

  if (manifestIcons && manifestBaseUrl) {
    for (const icon of manifestIcons) {
      const url = resolveSafeHttpUrl(icon.src, manifestBaseUrl);
      if (!url) {
        continue;
      }
      const dim = parseMaxIconDimension(icon.sizes);
      const purpose = icon.purpose?.toLowerCase() ?? "any";
      const isRaster = isRasterImageUrlOrType(url, icon.type);
      const isSvg =
        icon.type?.toLowerCase().includes("svg") ||
        url.split("?")[0]?.toLowerCase().endsWith(".svg");

      let score = 1000; // Prefer manifest icons over HTML favicons
      score += Math.min(dim, 1024);
      if (dim >= 192 && dim <= 512) {
        score += 250; // Sweet spot for app icons
      }
      if (isRaster) {
        score += 200;
      } else if (isSvg) {
        score -= 100;
      }
      if (purpose.includes("monochrome")) {
        score -= 400;
      } else if (purpose.includes("any")) {
        score += 50;
      }
      candidates.push({ url, score });
    }
  }

  for (const icon of htmlIcons) {
    const url = resolveSafeHttpUrl(icon.href, htmlBaseUrl);
    if (!url) {
      continue;
    }
    const dim = parseMaxIconDimension(icon.sizes);
    const isAppleTouch = icon.rel.includes("apple-touch-icon");
    const isRaster = isRasterImageUrlOrType(url, icon.type);
    const isIco =
      icon.type?.toLowerCase().includes("icon") ||
      url.split("?")[0]?.toLowerCase().endsWith(".ico");

    let score = isAppleTouch ? 600 : 300;
    score += Math.min(dim, 1024);
    if (isRaster) {
      score += 150;
    }
    if (isIco) {
      score -= 100;
    }
    candidates.push({ url, score });
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates[0]?.url ?? null;
}

const CATEGORY_KEYWORDS: Array<{ category: AppCategory; terms: string[] }> = [
  {
    category: "developer-tools",
    terms: [
      "developer",
      "developer tools",
      "dev",
      "programming",
      "code",
      "coding",
      "ide",
      "api",
      "git",
      "terminal",
      "devtools",
    ],
  },
  {
    category: "design",
    terms: [
      "design",
      "graphics",
      "graphics & design",
      "art",
      "drawing",
      "vector",
      "photo",
      "photography",
      "illustration",
      "ui",
      "ux",
    ],
  },
  {
    category: "productivity",
    terms: [
      "productivity",
      "business",
      "tasks",
      "todo",
      "calendar",
      "project",
      "workflow",
      "organization",
      "planner",
    ],
  },
  {
    category: "writing",
    terms: [
      "writing",
      "notes",
      "notebook",
      "markdown",
      "journal",
      "books",
      "reading",
      "blog",
      "editor",
      "document",
    ],
  },
  {
    category: "communication",
    terms: [
      "communication",
      "social",
      "chat",
      "messaging",
      "email",
      "mail",
      "forum",
      "community",
      "news",
      "rss",
    ],
  },
  {
    category: "media",
    terms: [
      "media",
      "music",
      "audio",
      "video",
      "podcast",
      "streaming",
      "entertainment",
      "player",
      "radio",
    ],
  },
  {
    category: "finance",
    terms: [
      "finance",
      "budget",
      "money",
      "banking",
      "accounting",
      "crypto",
      "investing",
      "expense",
    ],
  },
  {
    category: "education",
    terms: [
      "education",
      "learning",
      "study",
      "flashcards",
      "reference",
      "dictionary",
      "science",
      "math",
      "language",
    ],
  },
  {
    category: "health",
    terms: [
      "health",
      "fitness",
      "wellness",
      "medical",
      "meditation",
      "sleep",
      "nutrition",
      "habit",
      "lifestyle",
    ],
  },
  {
    category: "games",
    terms: ["games", "game", "gaming", "puzzle", "arcade", "chess", "trivia"],
  },
  {
    category: "utilities",
    terms: [
      "utilities",
      "utility",
      "tools",
      "calculator",
      "converter",
      "weather",
      "clock",
      "timer",
      "password",
      "security",
      "privacy",
    ],
  },
];

const VALID_CATEGORY_SET = new Set<string>(APP_CATEGORIES);

export function mapSuggestedCategory(
  manifestCategories?: string[],
  fallbackText?: string,
): AppCategory {
  if (manifestCategories && manifestCategories.length > 0) {
    for (const rawCat of manifestCategories) {
      const normalized = rawCat.trim().toLowerCase();
      if (VALID_CATEGORY_SET.has(normalized)) {
        return normalized as AppCategory;
      }
      for (const entry of CATEGORY_KEYWORDS) {
        if (
          entry.terms.some(
            (term) =>
              normalized === term ||
              normalized.includes(term) ||
              term.includes(normalized),
          )
        ) {
          return entry.category;
        }
      }
    }
  }

  if (fallbackText) {
    const lower = fallbackText.toLowerCase();
    for (const entry of CATEGORY_KEYWORDS) {
      if (
        entry.terms.some((term) => {
          const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          return new RegExp(`\\b${escaped}\\b`, "i").test(lower);
        })
      ) {
        return entry.category;
      }
    }
  }

  return "other";
}

function buildTagline(
  description: string,
  fallbackName: string,
): string {
  const trimmed = description.trim();
  if (!trimmed) {
    return `${fallbackName} web application`;
  }
  if (trimmed.length <= 140) {
    return trimmed;
  }
  // Prefer first sentence if it fits cleanly
  const firstSentenceMatch = trimmed.match(/^(.+?[.!?])(?:\s|$)/);
  if (
    firstSentenceMatch?.[1] &&
    firstSentenceMatch[1].length >= 16 &&
    firstSentenceMatch[1].length <= 155
  ) {
    return firstSentenceMatch[1];
  }
  return `${trimmed.slice(0, 157).trimEnd()}...`;
}

export function mergePwaMetadata(params: {
  finalUrl: string;
  htmlMeta: ExtractedHtmlMetadata;
  manifest: ParsedWebManifest | null;
  manifestUrl: string | null;
  warnings: string[];
}): ParsedPwaMetadata {
  const { finalUrl, htmlMeta, manifest, manifestUrl, warnings } = params;

  const canonicalUrl =
    resolveSafeHttpUrl(htmlMeta.canonicalHref, finalUrl) ??
    resolveSafeHttpUrl(htmlMeta.ogUrl, finalUrl) ??
    finalUrl;

  const fallbackHostName = (() => {
    try {
      return new URL(canonicalUrl).hostname.replace(/^www\./, "");
    } catch {
      return "Web App";
    }
  })();

  const rawName =
    manifest?.name ??
    manifest?.short_name ??
    htmlMeta.ogSiteName ??
    htmlMeta.ogTitle ??
    htmlMeta.twitterTitle ??
    htmlMeta.title ??
    fallbackHostName;

  const name = rawName.slice(0, 80).trim() || fallbackHostName.slice(0, 80);

  const rawDescription =
    manifest?.description ??
    htmlMeta.ogDescription ??
    htmlMeta.description ??
    htmlMeta.twitterDescription ??
    "";

  const description = (rawDescription || `${name} progressive web application.`)
    .slice(0, 8000)
    .trim();

  const tagline = buildTagline(rawDescription, name).slice(0, 160).trim();

  const iconUrl = selectBestIconUrl(
    manifest?.icons,
    manifestUrl,
    htmlMeta.icons,
    finalUrl,
  );

  const screenshotSet = new Set<string>();
  if (manifest?.screenshots && manifestUrl) {
    for (const shot of manifest.screenshots) {
      const resolved = resolveSafeHttpUrl(shot.src, manifestUrl);
      if (resolved && screenshotSet.size < 12) {
        screenshotSet.add(resolved);
      }
    }
  }
  if (screenshotSet.size === 0) {
    const ogImage =
      resolveSafeHttpUrl(htmlMeta.ogImage, finalUrl) ??
      resolveSafeHttpUrl(htmlMeta.twitterImage, finalUrl);
    if (ogImage && ogImage !== iconUrl) {
      screenshotSet.add(ogImage);
    }
  }

  const themeColor =
    normalizeHexColor(manifest?.theme_color) ??
    normalizeHexColor(htmlMeta.themeColor) ??
    normalizeHexColor(manifest?.background_color) ??
    null;

  const suggestedCategory = mapSuggestedCategory(
    manifest?.categories,
    `${name} ${description}`,
  );

  const standaloneDisplays = new Set(["standalone", "fullscreen", "minimal-ui"]);
  const offlineCapable = Boolean(
    htmlMeta.hasServiceWorkerHint ||
      (manifest?.display && standaloneDisplays.has(manifest.display)),
  );

  const suggestedSlug = generateSlug(manifest?.short_name ?? name, canonicalUrl);

  return {
    canonicalUrl,
    manifestUrl,
    name,
    suggestedSlug,
    tagline,
    description,
    iconUrl,
    screenshots: Array.from(screenshotSet),
    themeColor,
    suggestedCategory,
    offlineCapable,
    warnings,
  };
}
