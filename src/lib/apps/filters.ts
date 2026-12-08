import type { Metadata } from "next";
import { languageLabel, normalizeLanguageCode, normalizeLanguages } from "./languages";
import {
  APP_CATEGORIES,
  APP_PLATFORM_KEYS,
  APP_PRICING_OPTIONS,
  type AppCategory,
  type AppPlatformKey,
  type AppPricing,
  type AppRecord,
  type PublicApp,
  type TimestampValue,
} from "@/types";
import {
  APP_SORT_OPTIONS,
  CATEGORY_META,
  PLATFORM_META,
  PRICING_LABELS,
  type AppSortOption,
} from "./metadata";

export interface AppFilterState {
  q: string;
  platform: AppPlatformKey | null;
  category: AppCategory | null;
  openSourceOnly: boolean;
  pricing: AppPricing | null;
  language: string | null;
  sort: AppSortOption;
}

export const DEFAULT_APP_FILTER_STATE: AppFilterState = {
  q: "",
  platform: null,
  category: null,
  openSourceOnly: false,
  pricing: null,
  language: null,
  sort: "featured",
};

export function isVerifiedApp(
  app: Pick<PublicApp, "ownerVerifiedAt">,
): boolean {
  return Boolean(app.ownerVerifiedAt);
}

export function isPublicApp(app: PublicApp): boolean {
  return app.status === "approved";
}

export function filterApprovedApps<T extends PublicApp>(apps: readonly T[]): T[] {
  return apps.filter(isPublicApp);
}

export function getTimestampMillis(value: TimestampValue): number {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 0 : value.getTime();
  }
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? 0 : parsed;
  }
  if (value && typeof value === "object") {
    if (typeof value.toDate === "function") {
      const date = value.toDate();
      return Number.isNaN(date.getTime()) ? 0 : date.getTime();
    }
    if (typeof value.seconds === "number") {
      const nanos = typeof value.nanoseconds === "number" ? value.nanoseconds : 0;
      return value.seconds * 1000 + Math.floor(nanos / 1_000_000);
    }
  }
  return 0;
}

function buildSearchHaystack(app: PublicApp): string {
  const platformTerms = APP_PLATFORM_KEYS.filter((key) =>
    Boolean(app.platforms[key]),
  ).flatMap((key) => [
    key,
    PLATFORM_META[key].shortLabel,
    PLATFORM_META[key].label,
    app.platforms[key]?.label ?? "",
  ]);

  return [
    app.name,
    app.slug,
    app.tagline,
    app.description,
    app.category,
    CATEGORY_META[app.category].label,
    app.pricing,
    app.license ?? "",
    app.isOpenSource ? "open source oss" : "",
    ...platformTerms,
  ]
    .join(" ")
    .toLowerCase();
}

export function matchesSearchQuery(app: PublicApp, query: string): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) {
    return true;
  }
  const tokens = trimmed.split(/\s+/).filter(Boolean);
  const haystack = buildSearchHaystack(app);
  return tokens.every((token) => haystack.includes(token));
}

export function filterAndSortApps<T extends PublicApp>(
  apps: readonly T[],
  inputFilters: Partial<AppFilterState> = {},
): T[] {
  const filters: AppFilterState = {
    ...DEFAULT_APP_FILTER_STATE,
    ...inputFilters,
  };

  const filtered = filterApprovedApps(apps).filter((app) => {
    if (filters.platform && !app.platforms[filters.platform]) {
      return false;
    }
    if (filters.category && app.category !== filters.category) {
      return false;
    }
    if (filters.openSourceOnly && !app.isOpenSource) {
      return false;
    }
    const filterLanguage = filters.language ? normalizeLanguageCode(filters.language) : null;
    if (filters.language && (!filterLanguage || !normalizeLanguages(app.languages).includes(filterLanguage))) return false;
    if (filters.pricing && app.pricing !== filters.pricing) {
      return false;
    }
    if (filters.q && !matchesSearchQuery(app, filters.q)) {
      return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (filters.sort === "top-rated") {
      if (b.ratingAvg !== a.ratingAvg) {
        return b.ratingAvg - a.ratingAvg;
      }
      if (b.ratingCount !== a.ratingCount) {
        return b.ratingCount - a.ratingCount;
      }
      return getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
    }

    if (filters.sort === "newest") {
      const timeDiff =
        getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
      if (timeDiff !== 0) {
        return timeDiff;
      }
      return a.name.localeCompare(b.name);
    }

    // Default: "featured"
    if (a.featured !== b.featured) {
      return a.featured ? -1 : 1;
    }
    const aVerified = isVerifiedApp(a);
    const bVerified = isVerifiedApp(b);
    if (aVerified !== bVerified) {
      return aVerified ? -1 : 1;
    }
    if (b.ratingAvg !== a.ratingAvg) {
      return b.ratingAvg - a.ratingAvg;
    }
    if (b.ratingCount !== a.ratingCount) {
      return b.ratingCount - a.ratingCount;
    }
    const timeDiff =
      getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
    if (timeDiff !== 0) {
      return timeDiff;
    }
    return a.name.localeCompare(b.name);
  });
}

type SearchParamsInput =
  | URLSearchParams
  | { get: (key: string) => string | null }
  | Record<string, string | string[] | undefined>;

function readParam(params: SearchParamsInput, key: string): string | null {
  if ("get" in params && typeof params.get === "function") {
    return params.get(key);
  }
  const value = (params as Record<string, string | string[] | undefined>)[key];
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }
  return value ?? null;
}

function isPlatformKey(value: string | null): value is AppPlatformKey {
  return (
    value !== null &&
    (APP_PLATFORM_KEYS as readonly string[]).includes(value)
  );
}

function isCategory(value: string | null): value is AppCategory {
  return (
    value !== null && (APP_CATEGORIES as readonly string[]).includes(value)
  );
}

function isPricing(value: string | null): value is AppPricing {
  return (
    value !== null &&
    (APP_PRICING_OPTIONS as readonly string[]).includes(value)
  );
}

function isSortOption(value: string | null): value is AppSortOption {
  return (
    value !== null && (APP_SORT_OPTIONS as readonly string[]).includes(value)
  );
}

export function parseAppFilterParams(
  params: SearchParamsInput,
): AppFilterState {
  const rawQuery = readParam(params, "q")?.trim() ?? "";
  const rawPlatform = readParam(params, "platform")?.trim().toLowerCase() ?? null;
  const rawCategory = readParam(params, "category")?.trim().toLowerCase() ?? null;
  const rawOss = readParam(params, "oss")?.trim().toLowerCase() ?? null;
  const rawPricing = readParam(params, "pricing")?.trim().toLowerCase() ?? null;
  const rawLanguage = readParam(params, "language")?.trim().toLowerCase() ?? null;
  const rawSort = readParam(params, "sort")?.trim().toLowerCase() ?? null;

  return {
    q: rawQuery,
    platform: isPlatformKey(rawPlatform) ? rawPlatform : null,
    category: isCategory(rawCategory) ? rawCategory : null,
    openSourceOnly: rawOss === "1" || rawOss === "true",
    pricing: isPricing(rawPricing) ? rawPricing : null,
    language: rawLanguage ? normalizeLanguageCode(rawLanguage) : null,
    sort: isSortOption(rawSort) ? rawSort : "featured",
  };
}

export function serializeAppFilterParams(
  inputFilters: Partial<AppFilterState>,
): URLSearchParams {
  const filters: AppFilterState = {
    ...DEFAULT_APP_FILTER_STATE,
    ...inputFilters,
  };
  const params = new URLSearchParams();

  if (filters.q.trim()) {
    params.set("q", filters.q.trim());
  }
  if (filters.platform) {
    params.set("platform", filters.platform);
  }
  if (filters.category) {
    params.set("category", filters.category);
  }
  if (filters.openSourceOnly) {
    params.set("oss", "1");
  }
  if (filters.pricing) {
    params.set("pricing", filters.pricing);
  }
  const normalizedLanguage = filters.language ? normalizeLanguageCode(filters.language) : null;
  if (normalizedLanguage) params.set("language", normalizedLanguage);
  if (filters.sort !== "featured") {
    params.set("sort", filters.sort);
  }

  return params;
}

export function hasActiveFilters(filters: AppFilterState): boolean {
  return (
    filters.q.trim().length > 0 ||
    filters.platform !== null ||
    filters.category !== null ||
    filters.openSourceOnly ||
    filters.pricing !== null ||
    filters.language !== null
  );
}

export function countActiveFilters(filters: AppFilterState): number {
  let count = 0;
  if (filters.q.trim().length > 0) count += 1;
  if (filters.platform !== null) count += 1;
  if (filters.category !== null) count += 1;
  if (filters.openSourceOnly) count += 1;
  if (filters.pricing !== null) count += 1;
  if (filters.language !== null) count += 1;
  return count;
}

const DEFAULT_BROWSE_DESCRIPTION =
  "Search and filter Progressive Web Apps and cross-platform software by platform, category, pricing, and open-source license.";

export function buildBrowseMetadata(filters: AppFilterState): Metadata {
  const canonicalParams = serializeAppFilterParams({
    ...filters,
    q: "",
    sort: "featured",
  });
  const canonicalQuery = canonicalParams.toString();
  const canonical = canonicalQuery ? `/browse?${canonicalQuery}` : "/browse";

  const parts: string[] = [];
  if (filters.openSourceOnly) parts.push("Open Source");
  if (filters.pricing) parts.push(PRICING_LABELS[filters.pricing]);
  if (filters.category) parts.push(CATEGORY_META[filters.category].label);
  if (filters.platform) parts.push(PLATFORM_META[filters.platform].shortLabel);
  if (filters.language) parts.push(languageLabel(filters.language));

  const query = filters.q.trim();
  let title = "Browse";
  if (query && parts.length > 0) {
    title = `Search "${query}" · ${parts.join(" · ")} · Browse`;
  } else if (query) {
    title = `Search "${query}" · Browse`;
  } else if (parts.length > 0) {
    title = `Browse ${parts.join(" · ")} Apps`;
  }

  let description = DEFAULT_BROWSE_DESCRIPTION;
  if (
    filters.category &&
    !filters.platform &&
    !filters.pricing &&
    !filters.openSourceOnly &&
    !filters.language &&
    !query
  ) {
    const categoryMeta = CATEGORY_META[filters.category];
    description = `${categoryMeta.description} Browse ${categoryMeta.label} apps on Open App Store.`;
  } else if (
    filters.platform &&
    !filters.category &&
    !filters.pricing &&
    !filters.openSourceOnly &&
    !filters.language &&
    !query
  ) {
    description = `Browse ${PLATFORM_META[filters.platform].label} listings on Open App Store. Filter by category, pricing, and open-source license.`;
  } else if (parts.length > 0 || query) {
    const scope = parts.length > 0 ? `${parts.join(", ")} ` : "";
    const querySuffix = query ? ` matching "${query}"` : "";
    description = `Browse ${scope}apps${querySuffix} on Open App Store.`;
  }

  return {
    title,
    description,
    alternates: {
      canonical,
    },
  };
}

export const MAX_HERO_APPS = 6;

export const HERO_GALLERY_FULL_MESSAGE = `Hero gallery is full (${MAX_HERO_APPS}/${MAX_HERO_APPS}). Remove an app from the hero gallery before promoting another.`;

export interface HeroPromotionCheck {
  allowed: boolean;
  featuredCount: number;
  max: number;
}

export function canPromoteAppToHero(
  apps: readonly Pick<AppRecord, "id" | "status" | "featured">[],
  targetAppId: string,
): HeroPromotionCheck {
  const featuredApproved = apps.filter(
    (app) => app.status === "approved" && app.featured,
  );
  const alreadyFeatured = featuredApproved.some(
    (app) => app.id === targetAppId,
  );
  const featuredCount = featuredApproved.length;

  return {
    allowed: alreadyFeatured || featuredCount < MAX_HERO_APPS,
    featuredCount,
    max: MAX_HERO_APPS,
  };
}

export interface DiscoverSections<T extends PublicApp = PublicApp> {
  heroApps: T[];
  appOfTheDay: T | null;
  todaysApps: T[];
  openSourceHighlights: T[];
  recentlyAdded: T[];
  categoryCounts: Partial<Record<AppCategory, number>>;
  totalApps: number;
}

const MAX_TODAYS_APPS = 3;

function hashSeed(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x85ebca6b);
  hash ^= hash >>> 13;
  hash = Math.imul(hash, 0xc2b2ae35);
  hash ^= hash >>> 16;
  return hash >>> 0;
}

function getUtcDateKey(now: Date): string {
  const safeDate = Number.isNaN(now.getTime()) ? new Date() : now;
  return safeDate.toISOString().slice(0, 10);
}

function selectTodaysApps<T extends PublicApp>(
  candidates: readonly T[],
  now: Date,
): T[] {
  if (candidates.length === 0) {
    return [];
  }

  const withScreenshots = candidates.filter(
    (app) => app.screenshots.length > 0,
  );
  const pool =
    withScreenshots.length >= MAX_TODAYS_APPS ? withScreenshots : candidates;
  const dateKey = getUtcDateKey(now);

  return [...pool]
    .sort((a, b) => {
      const hashDiff =
        hashSeed(`${dateKey}:${a.id}`) - hashSeed(`${dateKey}:${b.id}`);
      if (hashDiff !== 0) {
        return hashDiff;
      }
      return a.id.localeCompare(b.id);
    })
    .slice(0, MAX_TODAYS_APPS);
}

function comparePromotedHeroApps(a: PublicApp, b: PublicApp): number {
  const aVerified = isVerifiedApp(a);
  const bVerified = isVerifiedApp(b);
  if (aVerified !== bVerified) {
    return aVerified ? -1 : 1;
  }
  const updatedDiff =
    getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt);
  if (updatedDiff !== 0) {
    return updatedDiff;
  }
  if (b.ratingAvg !== a.ratingAvg) {
    return b.ratingAvg - a.ratingAvg;
  }
  if (b.ratingCount !== a.ratingCount) {
    return b.ratingCount - a.ratingCount;
  }
  const createdDiff =
    getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
  if (createdDiff !== 0) {
    return createdDiff;
  }
  return a.name.localeCompare(b.name);
}

function compareFallbackHeroApps(a: PublicApp, b: PublicApp): number {
  const aVerified = isVerifiedApp(a);
  const bVerified = isVerifiedApp(b);
  if (aVerified !== bVerified) {
    return aVerified ? -1 : 1;
  }
  const aHasScreenshot = a.screenshots.length > 0 ? 1 : 0;
  const bHasScreenshot = b.screenshots.length > 0 ? 1 : 0;
  if (bHasScreenshot !== aHasScreenshot) {
    return bHasScreenshot - aHasScreenshot;
  }
  if (b.ratingAvg !== a.ratingAvg) {
    return b.ratingAvg - a.ratingAvg;
  }
  if (b.ratingCount !== a.ratingCount) {
    return b.ratingCount - a.ratingCount;
  }
  const createdDiff =
    getTimestampMillis(b.createdAt) - getTimestampMillis(a.createdAt);
  if (createdDiff !== 0) {
    return createdDiff;
  }
  return a.name.localeCompare(b.name);
}

export function getDiscoverSections<T extends PublicApp>(
  apps: readonly T[],
  now: Date = new Date(),
): DiscoverSections<T> {
  const approved = filterApprovedApps(apps);
  const promoted = approved.filter((app) => app.featured);
  const promotedHeroes = [...promoted]
    .sort(comparePromotedHeroApps)
    .slice(0, MAX_HERO_APPS);
  const promotedHeroIds = new Set(promotedHeroes.map((app) => app.id));
  const fallbackHeroes =
    promotedHeroes.length < MAX_HERO_APPS
      ? approved
          .filter((app) => !promotedHeroIds.has(app.id))
          .sort(compareFallbackHeroApps)
          .slice(0, MAX_HERO_APPS - promotedHeroes.length)
      : [];
  const heroApps = [...promotedHeroes, ...fallbackHeroes];

  const appOfTheDay = heroApps[0] ?? null;
  const heroIdSet = new Set(heroApps.map((app) => app.id));

  const nonHeroApproved = approved.filter((app) => !heroIdSet.has(app.id));
  const todaysApps = selectTodaysApps(nonHeroApproved, now);

  const openSourceHighlights = filterAndSortApps(approved, {
    openSourceOnly: true,
    sort: "top-rated",
  }).slice(0, 4);

  const recentlyAdded = filterAndSortApps(approved, {
    sort: "newest",
  }).slice(0, 6);

  const categoryCounts: Partial<Record<AppCategory, number>> = {};
  for (const app of approved) {
    categoryCounts[app.category] = (categoryCounts[app.category] ?? 0) + 1;
  }

  return {
    heroApps,
    appOfTheDay,
    todaysApps,
    openSourceHighlights,
    recentlyAdded,
    categoryCounts,
    totalApps: approved.length,
  };
}
