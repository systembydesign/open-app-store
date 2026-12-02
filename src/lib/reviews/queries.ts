import { getAdminDb } from "@/lib/firebase/admin";
import { isFirestoreConfigured } from "@/lib/apps/queries";
import { COLLECTIONS, type Review, type TimestampValue } from "@/types";

function serializeTimestamp(value: unknown): string {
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
  return new Date(0).toISOString();
}

export function normalizeReviewDoc(
  id: string,
  data: Record<string, unknown>,
): Review {
  return {
    id,
    appId: String(data.appId ?? ""),
    userId: String(data.userId ?? ""),
    userDisplayName: String(data.userDisplayName ?? "Member"),
    rating: typeof data.rating === "number" ? data.rating : 0,
    body: typeof data.body === "string" ? data.body : "",
    createdAt: serializeTimestamp(data.createdAt),
    updatedAt: serializeTimestamp(data.updatedAt),
  };
}

/**
 * Loads reviews for a given app ordered newest-first. Returns an empty array
 * gracefully when Firestore is not configured (e.g. static previews).
 */
export async function getReviewsForApp(appId: string): Promise<Review[]> {
  if (!appId.trim() || !isFirestoreConfigured()) {
    return [];
  }

  try {
    const db = getAdminDb();
    const snapshot = await db
      .collection(COLLECTIONS.REVIEWS)
      .where("appId", "==", appId)
      .orderBy("createdAt", "desc")
      .limit(100)
      .get();

    return snapshot.docs.map((doc) =>
      normalizeReviewDoc(doc.id, doc.data() as Record<string, unknown>),
    );
  } catch (error) {
    if (process.env.NODE_ENV !== "test") {
      console.warn(
        "[open-app-store] Could not load reviews from Firestore:",
        error instanceof Error ? error.message : String(error),
      );
    }
    return [];
  }
}
