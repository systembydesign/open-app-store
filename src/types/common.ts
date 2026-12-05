export const COLLECTIONS = {
  APPS: "apps",
  USERS: "users",
  FAVORITE_LISTS: "favoriteLists",
  REVIEWS: "reviews",
  /** Server-only slug reservations, written when an app is approved. */
  SLUGS: "slugs",
} as const;

export type CollectionName = (typeof COLLECTIONS)[keyof typeof COLLECTIONS];

/**
 * Represents a Firestore Timestamp-compatible object, Date, or ISO-8601 string
 * so domain models work cleanly across Firestore SDKs, Server Components, and JSON APIs.
 */
export interface FirestoreTimestampLike {
  seconds: number;
  nanoseconds: number;
  toDate?: () => Date;
}

export type TimestampValue = Date | string | FirestoreTimestampLike;
