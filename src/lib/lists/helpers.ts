import { favoriteListInputSchema, type FavoriteList } from "@/types";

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
