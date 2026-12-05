import type { Firestore, QueryDocumentSnapshot, Transaction } from "firebase-admin/firestore";
import { appSlugSchema, COLLECTIONS } from "@/types";

export const SLUG_TAKEN_MESSAGE =
  "Another listing already holds this slug. The developer must choose a different one.";

function createdMillis(doc: QueryDocumentSnapshot): number {
  return doc.get("createdAt")?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
}

/** Resolves a slug to its reservation holder, falling back to the oldest listing. */
export async function pickSlugMatch(
  db: Firestore,
  slug: string,
  docs: QueryDocumentSnapshot[],
): Promise<QueryDocumentSnapshot | undefined> {
  if (docs.length < 2) return docs[0];
  const reservation = appSlugSchema.safeParse(slug).success
    ? await db.collection(COLLECTIONS.SLUGS).doc(slug).get()
    : null;
  return (
    docs.find((doc) => doc.id === reservation?.get("appId")) ??
    [...docs].sort((a, b) => createdMillis(a) - createdMillis(b))[0]
  );
}

/**
 * Transaction reads that decide whether `appId` may publish under `slug`. A
 * reservation lapses when its holder is deleted or no longer uses the slug.
 */
export async function isSlugAvailable(
  db: Firestore,
  tx: Transaction,
  slug: string,
  appId: string,
): Promise<boolean> {
  const reservation = await tx.get(db.collection(COLLECTIONS.SLUGS).doc(slug));
  const holderId: unknown = reservation.get("appId");
  if (holderId === appId) return true;
  if (typeof holderId === "string") {
    const holder = await tx.get(db.collection(COLLECTIONS.APPS).doc(holderId));
    if (holder.get("slug") === slug) return false;
  }
  const matches = await tx.get(db.collection(COLLECTIONS.APPS).where("slug", "==", slug));
  return !matches.docs.some((doc) => doc.id !== appId && doc.get("status") === "approved");
}
