import { favoriteListInputSchema, type PublicApp, type FavoriteList } from "@/types";

export const MAX_FAVORITE_LIST_APPS = 200;

export const DEFAULT_LIST_SUGGESTIONS = [
  "Favorites",
  "Daily Tools",
  "Design",
] as const;

export function normalizeListName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

export function validateFavoriteListName(name: string): {
  valid: boolean;
  value?: string;
  error?: string;
} {
  const normalized = normalizeListName(name);
  const parsed = favoriteListInputSchema.shape.name.safeParse(normalized);
  if (!parsed.success) {
    return {
      valid: false,
      error: "List name must be between 1 and 80 characters.",
    };
  }
  return { valid: true, value: parsed.data };
}

export function addAppToListIds(appIds: string[], appId: string): string[] {
  const trimmedId = appId.trim();
  if (!trimmedId) {
    return appIds;
  }
  if (appIds.includes(trimmedId)) {
    return appIds;
  }
  if (appIds.length >= MAX_FAVORITE_LIST_APPS) {
    throw new Error(
      `A favorite list can hold at most ${MAX_FAVORITE_LIST_APPS} apps.`,
    );
  }
  return [...appIds, trimmedId];
}

export function removeAppFromListIds(appIds: string[], appId: string): string[] {
  return appIds.filter((id) => id !== appId);
}

export function toggleAppInListIds(appIds: string[], appId: string): string[] {
  return appIds.includes(appId)
    ? removeAppFromListIds(appIds, appId)
    : addAppToListIds(appIds, appId);
}

export function countListsContainingApp(
  lists: Pick<FavoriteList, "appIds">[],
  appId: string,
): number {
  return lists.filter((list) => list.appIds.includes(appId)).length;
}

/**
 * How a saved app ID resolves for the current viewer.
 *
 * - `catalog`: the app is in the public catalog the page was rendered with.
 * - `accessible`: the app is not in that catalog snapshot, but the viewer may
 *   read its document directly (Firestore rules allow only its owner or an
 *   admin), e.g. a pending, rejected or newly approved app.
 * - `loading`: the direct lookup has not finished yet.
 * - `unavailable`: the app is gone, or the viewer is not allowed to see it.
 */
export type FavoriteListEntry =
  | { kind: "catalog"; appId: string; app: PublicApp }
  | { kind: "accessible"; appId: string; app: PublicApp }
  | { kind: "loading"; appId: string }
  | { kind: "unavailable"; appId: string };

/**
 * Result of a direct lookup for an app missing from the catalog:
 * `undefined` = not looked up yet, `null` = missing or not readable.
 */
export type FavoriteAppLookups = ReadonlyMap<string, PublicApp | null>;

export function buildCatalogIndex(
  catalogApps: readonly PublicApp[],
): Map<string, PublicApp> {
  const map = new Map<string, PublicApp>();
  for (const app of catalogApps) {
    map.set(app.id, app);
    if (app.slug && !map.has(app.slug)) {
      map.set(app.slug, app);
    }
  }
  return map;
}

export function resolveFavoriteListEntry(
  appId: string,
  catalogIndex: ReadonlyMap<string, PublicApp>,
  lookups: FavoriteAppLookups,
): FavoriteListEntry {
  const catalogApp = catalogIndex.get(appId);
  if (catalogApp) {
    return { kind: "catalog", appId, app: catalogApp };
  }
  if (!lookups.has(appId)) {
    return { kind: "loading", appId };
  }
  const app = lookups.get(appId);
  if (!app) {
    return { kind: "unavailable", appId };
  }
  return { kind: "accessible", appId, app };
}

/** IDs saved in any list that the public catalog cannot resolve and that have not been looked up yet. */
export function getUnresolvedListAppIds(
  lists: readonly Pick<FavoriteList, "appIds">[],
  catalogIndex: ReadonlyMap<string, PublicApp>,
  lookups: FavoriteAppLookups,
): string[] {
  const ids = new Set<string>();
  for (const list of lists) {
    for (const appId of list.appIds) {
      if (!catalogIndex.has(appId) && !lookups.has(appId)) {
        ids.add(appId);
      }
    }
  }
  return [...ids];
}

/** Public detail page for approved apps; the developer dashboard otherwise. */
export function getFavoriteListAppHref(app: Pick<PublicApp, "slug" | "status">): string {
  return app.status === "approved" ? `/apps/${app.slug}` : "/developer";
}

export function getFavoriteListAppStatusLabel(
  app: Pick<PublicApp, "status">,
): string | null {
  switch (app.status) {
    case "pending":
      return "Pending review — not public yet";
    case "rejected":
      return "Not published — not public";
    default:
      return null;
  }
}

export function getFavoriteListAppDisplayName(
  app: Pick<PublicApp, "name"> | null | undefined,
): string {
  const name = app?.name?.trim();
  return name ? name : "Untitled app";
}
