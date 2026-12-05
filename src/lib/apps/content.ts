import { APP_PLATFORM_KEYS, type AppPlatforms } from "@/types/app";

/**
 * Public, developer-editable listing fields. Changing any of them on an approved
 * app sends it back to review. Keep in sync with `firebase/firestore.rules`.
 */
export const APP_CONTENT_FIELDS = [
  "slug",
  "name",
  "tagline",
  "description",
  "iconUrl",
  "screenshots",
  "platforms",
  "websiteUrl",
  "category",
  "pricing",
  "languages",
  "isOpenSource",
  "repoUrl",
  "license",
  "themeColor",
] as const;

export type AppContentField = (typeof APP_CONTENT_FIELDS)[number];

/** Changing the name or a destination link invalidates owner verification. */
export const APP_IDENTITY_FIELDS: readonly AppContentField[] = [
  "name",
  "platforms",
  "websiteUrl",
  "repoUrl",
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isWebUrl(value: unknown): value is string {
  return typeof value === "string" && /^https?:\/\//.test(value);
}

/** Drops malformed entries so one bad document cannot break a page. */
export function normalizePlatforms(value: unknown): AppPlatforms {
  const result: Record<string, Record<string, unknown>> = {};
  if (!isRecord(value)) return result;
  for (const key of APP_PLATFORM_KEYS) {
    const entry = value[key];
    if (!isRecord(entry) || !isWebUrl(entry.url)) continue;
    const link: Record<string, unknown> = { url: entry.url };
    for (const field of ["label", "minVersion"]) {
      if (typeof entry[field] === "string") link[field] = entry[field];
    }
    if (key === "pwa") {
      if (isWebUrl(entry.manifestUrl)) link.manifestUrl = entry.manifestUrl;
      if (typeof entry.offlineCapable === "boolean") link.offlineCapable = entry.offlineCapable;
      if (typeof entry.installNotes === "string") link.installNotes = entry.installNotes;
    }
    result[key] = link;
  }
  return result as AppPlatforms;
}

export function normalizeScreenshots(value: unknown): string[] {
  return Array.isArray(value) ? value.filter(isWebUrl) : [];
}

/** JSON with sorted object keys, so key order never counts as a change. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(value, (_key, item) =>
    isRecord(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)))
      : item,
  ) ?? "null";
}

function comparable(field: AppContentField, value: unknown): string {
  if (field === "websiteUrl") return stableStringify(value ?? null);
  if (field === "languages") return stableStringify(value ?? []);
  if (field === "platforms" && isRecord(value) && isRecord(value.pwa) && value.pwa.offlineCapable === false) {
    const pwa = { ...value.pwa };
    delete pwa.offlineCapable;
    return stableStringify({ ...value, pwa });
  }
  return stableStringify(value);
}

export function changedContentFields(
  stored: Record<string, unknown>,
  next: Record<AppContentField, unknown>,
): AppContentField[] {
  return APP_CONTENT_FIELDS.filter(
    (field) => comparable(field, stored[field]) !== comparable(field, next[field]),
  );
}
