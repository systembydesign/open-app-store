import { getAdminDb } from "@/lib/firebase/admin";

/** Server-only collection: Firestore rules deny all client access by default. */
export const PWA_PARSE_RATE_LIMIT_COLLECTION = "pwaParseRateLimits";
export const PWA_PARSE_LIMIT = 10;
export const PWA_PARSE_WINDOW_MS = 10 * 60 * 1000;

export type PwaParseQuota = { allowed: true } | { allowed: false; retryAfterSeconds: number };

/**
 * Counts one lookup against the user's fixed window. Stored in Firestore so the
 * limit holds across server instances.
 */
export async function consumePwaParseQuota(uid: string, now = Date.now()): Promise<PwaParseQuota> {
  const db = getAdminDb();
  const ref = db.collection(PWA_PARSE_RATE_LIMIT_COLLECTION).doc(uid);
  return db.runTransaction(async (tx): Promise<PwaParseQuota> => {
    const data = (await tx.get(ref)).data();
    const active =
      typeof data?.windowStartedAt === "number" && now - data.windowStartedAt < PWA_PARSE_WINDOW_MS;
    const windowStartedAt: number = active ? data!.windowStartedAt : now;
    const count = active ? Number(data!.count) || 0 : 0;
    if (count >= PWA_PARSE_LIMIT) {
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil((windowStartedAt + PWA_PARSE_WINDOW_MS - now) / 1000),
      };
    }
    tx.set(ref, { windowStartedAt, count: count + 1 });
    return { allowed: true };
  });
}
