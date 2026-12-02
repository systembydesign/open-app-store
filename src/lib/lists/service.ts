import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { getFirebaseDb, isFirebaseClientConfigured } from "@/lib/firebase/client";
import {
  COLLECTIONS,
  favoriteListInputSchema,
  type FavoriteList,
  type TimestampValue,
} from "@/types";
import { normalizeListName } from "./helpers";

function serializeClientTimestamp(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (value && typeof value === "object") {
    const candidate = value as TimestampValue & { toDate?: () => Date };
    if (typeof candidate.toDate === "function") {
      return candidate.toDate().toISOString();
    }
    if ("seconds" in candidate && typeof candidate.seconds === "number") {
      return new Date(candidate.seconds * 1000).toISOString();
    }
  }
  return new Date().toISOString();
}

export function subscribeUserFavoriteLists(
  ownerId: string,
  onLists: (lists: FavoriteList[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  if (!isFirebaseClientConfigured()) {
    onLists([]);
    return () => {};
  }

  const db = getFirebaseDb();
  const listsQuery = query(
    collection(db, COLLECTIONS.FAVORITE_LISTS),
    where("ownerId", "==", ownerId),
    orderBy("updatedAt", "desc"),
  );

  return onSnapshot(
    listsQuery,
    (snapshot) => {
      const lists: FavoriteList[] = snapshot.docs.map((item) => {
        const data = item.data();
        return {
          id: item.id,
          ownerId: String(data.ownerId ?? ownerId),
          name: String(data.name ?? "Untitled List"),
          appIds: Array.isArray(data.appIds)
            ? data.appIds.filter((id): id is string => typeof id === "string")
            : [],
          createdAt: serializeClientTimestamp(data.createdAt),
          updatedAt: serializeClientTimestamp(data.updatedAt),
        };
      });
      onLists(lists);
    },
    (error) => {
      onError?.(error);
    },
  );
}

export async function createFavoriteList(
  ownerId: string,
  name: string,
  initialAppIds: string[] = [],
): Promise<string> {
  const parsed = favoriteListInputSchema.parse({
    name: normalizeListName(name),
    appIds: initialAppIds,
  });

  const db = getFirebaseDb();
  const docRef = await addDoc(collection(db, COLLECTIONS.FAVORITE_LISTS), {
    ownerId,
    name: parsed.name,
    appIds: parsed.appIds,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return docRef.id;
}

export async function renameFavoriteList(
  listId: string,
  name: string,
): Promise<void> {
  const parsedName = favoriteListInputSchema.shape.name.parse(
    normalizeListName(name),
  );
  const db = getFirebaseDb();
  await updateDoc(doc(db, COLLECTIONS.FAVORITE_LISTS, listId), {
    name: parsedName,
    updatedAt: serverTimestamp(),
  });
}

export async function updateFavoriteListApps(
  listId: string,
  appIds: string[],
): Promise<void> {
  const parsedAppIds = favoriteListInputSchema.shape.appIds.parse(appIds);
  const db = getFirebaseDb();
  await updateDoc(doc(db, COLLECTIONS.FAVORITE_LISTS, listId), {
    appIds: parsedAppIds,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteFavoriteList(listId: string): Promise<void> {
  const db = getFirebaseDb();
  await deleteDoc(doc(db, COLLECTIONS.FAVORITE_LISTS, listId));
}
