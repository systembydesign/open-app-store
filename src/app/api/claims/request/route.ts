import { NextResponse, type NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { isFirestoreConfigured } from "@/lib/apps/queries";
import { verifyRequestUser } from "@/lib/firebase/request-auth";
import { assertRateLimit } from "@/lib/claims";
import { COLLECTIONS } from "@/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if (!isFirestoreConfigured()) return NextResponse.json({ error: "Firebase is not configured on this server." }, { status: 503 });
  const user = await verifyRequestUser(request);
  if (!user) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Invalid request." }, { status: 400 }); }
  const appId = typeof body.appId === "string" ? body.appId : "";
  const kind = body.kind;
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(appId) || !["correction", "removal"].includes(String(kind)) || message.length < 10 || message.length > 2000) {
    return NextResponse.json({ error: "Choose correction or removal and include a message (10–2,000 characters)." }, { status: 400 });
  }
  try { await assertRateLimit(user.uid, "request"); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Rate limit reached." }, { status: 429 }); }

  const db = getAdminDb();
  const appRef = db.collection(COLLECTIONS.APPS).doc(appId);
  const requestRef = db.collection("listingRequests").doc();
  try {
    await db.runTransaction(async (tx) => {
      const app = await tx.get(appRef);
      if (!app.exists || app.data()?.ownerId !== user.uid || !app.data()?.ownerVerifiedAt) throw new Error("A verified owner is required to request listing changes.");
      tx.create(requestRef, {
        appId,
        uid: user.uid,
        kind,
        message,
        status: "open",
        createdAt: FieldValue.serverTimestamp(),
      });
    });
    return NextResponse.json({ submitted: true });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Could not submit request." }, { status: 403 });
  }
}
