import { destinationUrl, plainText } from "@/lib/fdroid/metadata";
import { validateTargetUrl } from "@/lib/pwa-parser/ssrf";
import {
  appSlugSchema,
  appSubmissionSchema,
  type AppCategory,
  type AppPlatforms,
  type AppSubmissionInput,
} from "@/types";
import type { RawWikidataItem } from "./sparql";

export const WIKIDATA_OWNER_ID = "system-wikidata-import";
export const WIKIDATA_IMPORTED_FROM = "wikidata";

const ANDROID_PACKAGE_RE = /^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+$/;
const SAFE_WIKIMEDIA_HOSTS = new Set([
  "commons.wikimedia.org",
  "upload.wikimedia.org",
]);
const SAFE_IMAGE_EXT_RE = /\.(?:png|jpe?g|webp|svg)$/i;
const QID_ONLY_RE = /^Q\d+$/i;

export interface WikidataCandidate {
  qid: string;
  sourceUrl: string;
  name: string;
  tagline: string;
  description: string;
  iconUrl: string;
  platforms: Pick<AppPlatforms, "ios" | "android">;
  websiteUrl: string | null;
  repoUrl: string | null;
  isOpenSource: boolean;
  license: string | null;
  pricing: "unknown";
  category: AppCategory;
  developer: string | null;
  fdroidPackageId: string | null;
  appleAppStoreId: string | null;
  googlePlayPackageId: string | null;
  proposedSlug: string;
  rawInstances: string[];
  rawGenres: string[];
}

export interface RejectedWikidataCandidate {
  qid: string;
  name: string | null;
  reason: string;
}

export function normalizeAppleAppStoreId(raw: string): string | null {
  const cleaned = raw.trim().replace(/^id/i, "");
  return /^\d+$/.test(cleaned) ? cleaned : null;
}

export function appleAppStoreUrl(id: string): string {
  return `https://apps.apple.com/app/id${id}`;
}

export function normalizeGooglePlayPackageId(raw: string): string | null {
  const cleaned = raw.trim();
  return ANDROID_PACKAGE_RE.test(cleaned) ? cleaned : null;
}

export function googlePlayStoreUrl(packageId: string): string {
  return `https://play.google.com/store/apps/details?id=${packageId}`;
}

export function normalizeWikimediaImageUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048 || /\s/.test(trimmed)) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (
    parsed.protocol === "http:" &&
    host === "commons.wikimedia.org" &&
    parsed.pathname.startsWith("/wiki/Special:FilePath/")
  ) {
    parsed.protocol = "https:";
  }

  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    parsed.port ||
    !SAFE_WIKIMEDIA_HOSTS.has(host)
  ) {
    return null;
  }

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(parsed.pathname);
  } catch {
    decodedPath = parsed.pathname;
  }

  if (!SAFE_IMAGE_EXT_RE.test(decodedPath)) {
    return null;
  }

  return parsed.href;
}

export function selectIconUrl(
  icons: readonly string[],
  logos: readonly string[],
): string | null {
  for (const icon of icons) {
    const normalized = normalizeWikimediaImageUrl(icon);
    if (normalized) return normalized;
  }
  for (const logo of logos) {
    const normalized = normalizeWikimediaImageUrl(logo);
    if (normalized) return normalized;
  }
  return null;
}

export function normalizeCandidateWebsiteUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048 || /\s/.test(trimmed)) return null;
  if (/\.(?:apk|aab|exe|dmg|zip|tar\.gz|tgz)$/i.test(trimmed)) return null;
  try {
    const parsed = validateTargetUrl(trimmed);
    if (parsed.username || parsed.password || parsed.port) return null;
    if (!parsed.hostname.includes(".")) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

const NON_OSS_LICENSE_RE =
  /\b(?:proprietary|freeware|shareware|commercial|all rights reserved|source-available|business source license|non-?commercial|by-nc|by-nd|no\s+derivatives)\b/i;

const OSS_LICENSE_PATTERNS: Array<[RegExp, string]> = [
  [/\bgnu affero general public license\b|\bagpl/i, "AGPL"],
  [/\bgnu lesser general public license\b|\blgpl/i, "LGPL"],
  [/\bgnu general public license\b|\bgpl/i, "GPL"],
  [/\bapache(?:\s+software)?\s+license\b/i, "Apache"],
  [/\bmit\s+license\b|^mit$/i, "MIT"],
  [/\bbsd\b/i, "BSD"],
  [/\bmozilla public license\b|\bmpl/i, "MPL"],
  [/\bisc\s+license\b|^isc$/i, "ISC"],
  [/\beclipse public license\b|\bepl\b/i, "EPL"],
  [/\bcc0\b|creative commons zero/i, "CC0"],
  [/\bunlicense\b/i, "Unlicense"],
  [/\bwtfpl\b/i, "WTFPL"],
  [/\bzlib\b/i, "zlib"],
  [/\bboost software license\b/i, "BSL"],
  [/\bartistic license\b/i, "Artistic"],
  [/\bcddl\b|common development and distribution/i, "CDDL"],
  [/\beupl\b|european union public licence/i, "EUPL"],
  [/\bcecill\b/i, "CeCILL"],
  [/\bpostgresql license\b/i, "PostgreSQL"],
  [/\bpython software foundation\b/i, "PSF"],
  [/\bopenssl license\b/i, "OpenSSL"],
];

function shortenLicenseLabel(label: string, fallbackShort: string): string {
  const cleaned = plainText(label).replace(/\s+/g, " ").trim();
  if (cleaned.length <= 60) return cleaned;
  const compact = cleaned
    .replace(/,\s*version\s+/gi, " ")
    .replace(/\s+or\s+(?:any\s+)?later(?:\s+version)?/gi, "+")
    .replace(/\s+License$/i, "");
  if (compact.length <= 60) return compact;
  return fallbackShort;
}

export function recognizeOpenSourceLicense(
  licenses: readonly string[],
): string | null {
  for (const raw of licenses) {
    const cleaned = plainText(raw).trim();
    if (!cleaned || NON_OSS_LICENSE_RE.test(cleaned)) {
      continue;
    }
    for (const [pattern, shortName] of OSS_LICENSE_PATTERNS) {
      if (pattern.test(cleaned)) {
        return shortenLicenseLabel(cleaned, shortName);
      }
    }
  }
  return null;
}

const CATEGORY_RULES: Array<[AppCategory, RegExp]> = [
  [
    "games",
    /\b(?:video game|mobile game|browser game|computer game|indie game|arcade game|puzzle game|board game|card game|role-playing|rpg|mmorpg|platformer|shooter|roguelike|visual novel|interactive fiction|action-adventure|strategy video game|simulation video game|adventure video game|word game|trivia)\b/i,
  ],
  [
    "developer-tools",
    /\b(?:integrated development environment|source-?code editor|text editor|code editor|terminal emulator|git client|version control|debugger|software development|api client|programming)\b/i,
  ],
  [
    "design",
    /\b(?:graphics software|vector graphics|raster graphics|photo editor|image editor|drawing|illustration|cad|computer-aided design|3d computer graphics|font editor|ui design)\b/i,
  ],
  [
    "finance",
    /\b(?:finance|banking|mobile banking|cryptocurrency|digital wallet|bitcoin|accounting|budget|payment|stock market|trading|ledger|expense)\b/i,
  ],
  [
    "education",
    /\b(?:education|educational|language learning|flashcard|spaced repetition|encyclopedia|astronomy|mathematics|science|dictionary|museum|wikipedia)\b/i,
  ],
  [
    "health",
    /\b(?:health|fitness|workout|meditation|mindfulness|sleep|medical|nutrition|running|cycling|wellness|exercise|habit tracker)\b/i,
  ],
  [
    "writing",
    /\b(?:word processor|markdown|e-book|ebook|e-reader|reading|journal|blog|note-taking|notes app|reference)\b/i,
  ],
  [
    "media",
    /\b(?:media player|music|audio|podcast|video player|video streaming|streaming media|camera|photography|radio|television|karaoke)\b/i,
  ],
  [
    "communication",
    /\b(?:instant messaging|messaging|chat|email|e-mail|voip|social networking|social media|mastodon|matrix|fediverse|rss|news aggregator|web browser|microblogging|forum|video conferencing)\b/i,
  ],
  [
    "productivity",
    /\b(?:productivity|calendar|task manager|to-do|office suite|spreadsheet|presentation|project management|time tracking|automation|cloud storage)\b/i,
  ],
  [
    "utilities",
    /\b(?:utility|utilities|file manager|password manager|authenticator|two-factor|vpn|security|antivirus|backup|weather|calculator|clock|alarm|navigation|map|scanner|qr code|translator)\b/i,
  ],
];

export function mapWikidataCategory(
  instances: readonly string[],
  genres: readonly string[],
): AppCategory {
  const combined = [...instances, ...genres].map((s) => s.toLowerCase());
  for (const [category, pattern] of CATEGORY_RULES) {
    if (combined.some((label) => pattern.test(label))) {
      return category;
    }
  }
  if (combined.some((label) => /\bgame\b/.test(label) && !/\bgame engine\b/.test(label))) {
    return "games";
  }
  return "other";
}

export function truncateText(value: string, maxLength: number): string {
  const cleaned = plainText(value).replace(/\s+/g, " ").trim();
  if (cleaned.length <= maxLength) return cleaned;
  return cleaned.slice(0, maxLength).trim();
}

export function buildProposedSlug(name: string, qid: string): string {
  const suffix = qid.toLowerCase();
  const base = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "");

  if (base.length >= 2) {
    const maxBase = 80 - suffix.length - 1;
    const candidate = `${base.slice(0, maxBase).replace(/-+$/g, "")}-${suffix}`;
    if (appSlugSchema.safeParse(candidate).success) {
      return candidate;
    }
  }

  return `wikidata-${suffix}`;
}

export function buildFallbackDescription(platforms: Pick<AppPlatforms, "ios" | "android">): string {
  if (platforms.ios && platforms.android) {
    return "Mobile app available on App Store / Google Play";
  }
  if (platforms.ios) {
    return "Mobile app available on App Store";
  }
  return "Mobile app available on Google Play";
}

export function mapRawWikidataItem(
  item: RawWikidataItem,
): { ok: true; candidate: WikidataCandidate } | { ok: false; rejected: RejectedWikidataCandidate } {
  const rawName = item.enLabel ? plainText(item.enLabel) : "";
  if (!rawName || QID_ONLY_RE.test(rawName)) {
    return {
      ok: false,
      rejected: {
        qid: item.qid,
        name: rawName || null,
        reason: "missing_english_label",
      },
    };
  }

  const name = truncateText(rawName, 80);
  if (!name) {
    return {
      ok: false,
      rejected: { qid: item.qid, name: null, reason: "empty_name" },
    };
  }

  const iconUrl = selectIconUrl(item.icons, item.logos);
  if (!iconUrl) {
    return {
      ok: false,
      rejected: { qid: item.qid, name, reason: "invalid_or_missing_icon" },
    };
  }

  const appleAppStoreId =
    item.appStoreIds.map(normalizeAppleAppStoreId).find(Boolean) ?? null;
  const googlePlayPackageId =
    item.playStoreIds.map(normalizeGooglePlayPackageId).find(Boolean) ?? null;

  const platforms: Pick<AppPlatforms, "ios" | "android"> = {};
  if (appleAppStoreId) {
    platforms.ios = {
      url: appleAppStoreUrl(appleAppStoreId),
      label: "App Store",
    };
  }
  if (googlePlayPackageId) {
    platforms.android = {
      url: googlePlayStoreUrl(googlePlayPackageId),
      label: "Google Play",
    };
  }

  if (!platforms.ios && !platforms.android) {
    return {
      ok: false,
      rejected: { qid: item.qid, name, reason: "invalid_or_missing_store_ids" },
    };
  }

  const rawDesc = item.enDescription ? plainText(item.enDescription) : "";
  const fallback = buildFallbackDescription(platforms);
  const tagline = truncateText(rawDesc || fallback, 160);
  const description = truncateText(rawDesc || fallback, 8000);

  const repoUrl = item.repos.map((url) => destinationUrl(url)).find(Boolean) ?? null;
  const websiteUrl =
    item.websites.map((url) => normalizeCandidateWebsiteUrl(url)).find(Boolean) ?? null;

  const recognizedLicense = recognizeOpenSourceLicense(item.licenses);
  const isOpenSource = Boolean(repoUrl && recognizedLicense);
  const license = isOpenSource ? recognizedLicense : null;

  const developerRaw = item.developers[0] ?? item.publishers[0] ?? null;
  const developer = developerRaw ? truncateText(developerRaw, 500) || null : null;

  const fdroidPackageId =
    item.fdroidIds.map(normalizeGooglePlayPackageId).find(Boolean) ?? null;

  const category = mapWikidataCategory(item.instances, item.genres);
  const proposedSlug = buildProposedSlug(name, item.qid);

  const submissionCheck = appSubmissionSchema.safeParse({
    slug: proposedSlug,
    name,
    tagline,
    description,
    iconUrl,
    screenshots: [],
    platforms,
    websiteUrl,
    category,
    pricing: "unknown",
    isOpenSource,
    repoUrl,
    license,
    themeColor: null,
    importedFrom: WIKIDATA_IMPORTED_FROM,
  });

  if (!submissionCheck.success) {
    return {
      ok: false,
      rejected: {
        qid: item.qid,
        name,
        reason: `schema_rejected:${submissionCheck.error.issues[0]?.path.join(".") || "unknown"}`,
      },
    };
  }

  return {
    ok: true,
    candidate: {
      qid: item.qid,
      sourceUrl: `https://www.wikidata.org/wiki/${item.qid}`,
      name,
      tagline,
      description,
      iconUrl,
      platforms,
      websiteUrl,
      repoUrl,
      isOpenSource,
      license,
      pricing: "unknown",
      category,
      developer,
      fdroidPackageId,
      appleAppStoreId,
      googlePlayPackageId,
      proposedSlug,
      rawInstances: item.instances,
      rawGenres: item.genres,
    },
  };
}

export function buildSubmissionInputFromCandidate(
  candidate: WikidataCandidate,
  slug: string,
): AppSubmissionInput {
  return appSubmissionSchema.parse({
    slug,
    name: candidate.name,
    tagline: candidate.tagline,
    description: candidate.description,
    iconUrl: candidate.iconUrl,
    screenshots: [],
    platforms: candidate.platforms,
    websiteUrl: candidate.websiteUrl,
    category: candidate.category,
    pricing: "unknown",
    isOpenSource: candidate.isOpenSource,
    repoUrl: candidate.repoUrl,
    license: candidate.license,
    themeColor: null,
    importedFrom: WIKIDATA_IMPORTED_FROM,
  });
}
