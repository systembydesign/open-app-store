import { getAdminDb } from "@/lib/firebase/admin";

/** Server-only collections: Firestore rules deny all client access by default. */
export const PWA_PARSE_LIMIT = {
  collection: "pwaParseRateLimits",
  max: 10,
  windowMs: 10 * 60 * 1000,
};
export const REVIEW_WRITE_LIMIT = {
  collection: "reviewWriteRateLimits",
  max: 20,
  windowMs: 10 * 60 * 1000,
};

export type RateLimit = typeof PWA_PARSE_LIMIT;
export type Quota = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/**
 * Counts one call against the user's fixed window. Stored in Firestore so the
 * limit holds across server instances.
 */
export async function consumeQuota(limit: RateLimit, uid: string, now = Date.now()): Promise<Quota> {
  const db = getAdminDb();
  const ref = db.collection(limit.collection).doc(uid);
  return db.runTransaction(async (tx): Promise<Quota> => {
    const data = (await tx.get(ref)).data();
    const active =
      typeof data?.windowStartedAt === "number" && now - data.windowStartedAt < limit.windowMs;
    const windowStartedAt: number = active ? data!.windowStartedAt : now;
    const count = active ? Number(data!.count) || 0 : 0;
    if (count >= limit.max) {
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil((windowStartedAt + limit.windowMs - now) / 1000),
      };
    }
    tx.set(ref, { windowStartedAt, count: count + 1 });
    return { allowed: true };
  });
}
