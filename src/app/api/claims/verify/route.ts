import { NextResponse, type NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { isFirestoreConfigured } from "@/lib/apps/queries";
import { verifyRequestUser } from "@/lib/firebase/request-auth";
import { appDomains, assertRateLimit, canConsumeClaim, claimCollectionName, hasDnsProofHash, isClaimEligibleListing, isClaimExpired } from "@/lib/claims";
import { COLLECTIONS } from "@/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!isFirestoreConfigured()) return NextResponse.json({ error: "Firebase is not configured on this server." }, { status: 503 });
  const user = await verifyRequestUser(request);
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const claimId = typeof body.claimId === "string" ? body.claimId : "";
  if (!/^[A-Za-z0-9_-]{20,128}$/.test(claimId)) return NextResponse.json({ error: "Invalid claim." }, { status: 400 });
  try { await assertRateLimit(user.uid, "verify"); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Rate limit reached." }, { status: 429 }); }

  const db = getAdminDb();
  const claimRef = db.collection(claimCollectionName).doc(claimId);
  const snapshot = await claimRef.get();
  const claim = snapshot.data();
  if (!claim || claim.uid !== user.uid) return NextResponse.json({ error: "Claim not found." }, { status: 404 });
  if (claim.status !== "pending") return NextResponse.json({ error: "This claim has already been used or cancelled." }, { status: 409 });
  if (isClaimExpired(claim.expiresAt?.toMillis?.() ?? 0)) {
    await claimRef.update({ status: "expired", expiredAt: FieldValue.serverTimestamp() });
    return NextResponse.json({ error: "Claim token expired. Start a new claim." }, { status: 410 });
  }
  if (!await hasDnsProofHash(String(claim.domain), String(claim.tokenHash))) {
    return NextResponse.json({ error: "DNS proof was not found. Add the TXT record and try again." }, { status: 400 });
  }

  try {
    await db.runTransaction(async (tx) => {
      const [currentClaim, appSnapshot] = await Promise.all([
        tx.get(claimRef),
        tx.get(db.collection(COLLECTIONS.APPS).doc(String(claim.appId))),
      ]);
      const current = currentClaim.data();
      const app = appSnapshot.data();
      if (!current || !canConsumeClaim({ uid: current.uid, status: current.status, expiresAtMs: current.expiresAt?.toMillis?.() ?? 0 }, user.uid) || current.tokenHash !== claim.tokenHash) throw new Error("This claim has already been used or expired.");
      if (!app || app.ownerVerifiedAt || !isClaimEligibleListing(app.ownerId) || app.ownerId !== claim.originalOwnerId || (app.importedFrom ?? null) !== claim.importedFrom || !appDomains(app).includes(claim.domain)) throw new Error("Listing ownership or official domain changed. Start a new claim.");
      tx.update(db.collection(COLLECTIONS.APPS).doc(String(claim.appId)), {
        ownerId: user.uid,
        ownerVerifiedAt: FieldValue.serverTimestamp(),
        ownerVerifiedDomain: claim.domain,
        ownerVerificationMethod: "dns",
        ownerVerifiedBy: null,
        ownerVerificationReason: null,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(claimRef, { status: "used", usedAt: FieldValue.serverTimestamp() });
    });
    return NextResponse.json({ verified: true, appId: claim.appId });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Claim verification failed." }, { status: 409 });
  }
}
