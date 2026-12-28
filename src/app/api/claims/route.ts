import { NextResponse, type NextRequest } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { pickSlugMatch } from "@/lib/apps/slugs";
import { isFirestoreConfigured } from "@/lib/apps/queries";
import { verifyRequestUser } from "@/lib/firebase/request-auth";
import { appDomains, assertRateLimit, claimCollectionName, claimErrorResponse, claimTokenTtl, isClaimEligibleListing, newClaimToken, normalizeClaimDomain, tokenDigest } from "@/lib/claims";
import { COLLECTIONS } from "@/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!isFirestoreConfigured()) return NextResponse.json({ error: "Firebase is not configured on this server." }, { status: 503 });
  const user = await verifyRequestUser(request);
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const appId = typeof body.appId === "string" ? body.appId.trim() : "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(appId)) return NextResponse.json({ error: "Invalid app id." }, { status: 400 });
  let domain: string;
  try { domain = normalizeClaimDomain(typeof body.domain === "string" ? body.domain : ""); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Invalid domain." }, { status: 400 }); }

  try {
    const db = getAdminDb();
    let appRef = db.collection(COLLECTIONS.APPS).doc(appId);
    let app = await appRef.get();
    if (!app.exists) {
      const matches = await db.collection(COLLECTIONS.APPS).where("slug", "==", appId).get();
      const approved = matches.docs.filter((doc) => doc.get("status") === "approved");
      const match = await pickSlugMatch(db, appId, approved.length > 0 ? approved : matches.docs);
      if (match) { appRef = match.ref; app = match; }
    }
    if (!app.exists) return NextResponse.json({ error: "App not found." }, { status: 404 });
    const data = app.data()!;
    if (data.ownerVerifiedAt) return NextResponse.json({ error: "This listing already has a verified owner." }, { status: 409 });
    if (!isClaimEligibleListing(data.ownerId)) {
      return NextResponse.json({ error: "This listing is not eligible for an ownership claim." }, { status: 403 });
    }
    if (!appDomains(data).includes(domain)) return NextResponse.json({ error: "The domain must exactly match an existing official website, PWA, or web link on this listing." }, { status: 400 });

    await assertRateLimit(user.uid, "start");

    const token = newClaimToken();
    const expiresAt = Date.now() + claimTokenTtl();
    const claimRef = db.collection(claimCollectionName).doc();
    await claimRef.create({
      appId: appRef.id,
      uid: user.uid,
      domain,
      tokenHash: tokenDigest(token),
      status: "pending",
      originalOwnerId: data.ownerId,
      importedFrom: data.importedFrom ?? null,
      createdAt: FieldValue.serverTimestamp(),
      expiresAt: Timestamp.fromMillis(expiresAt),
    });
    return NextResponse.json({ claimId: claimRef.id, appId: appRef.id, domain, token, expiresAt, recordName: `_openappstore-claim.${domain}` });
  } catch (error) {
    return claimErrorResponse("Failed to start claim:", "Could not start ownership claim.", error);
  }
}
