import { NextResponse, type NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { internalErrorResponse } from "@/lib/api-error";
import { getAdminDb } from "@/lib/firebase/admin";
import { isDecodedAdmin, verifyRequestUser } from "@/lib/firebase/request-auth";
import { isFirestoreConfigured } from "@/lib/apps/queries";

export const runtime = "nodejs";
const REQUESTS = "listingRequests";
const VALID_STATUSES = new Set(["open", "in_review", "resolved", "declined"]);

export async function PATCH(request: NextRequest, context: { params: Promise<{ requestId: string }> }) {
  if (!isFirestoreConfigured()) return NextResponse.json({ error: "Firebase is not configured on this server." }, { status: 503 });
  const decoded = await verifyRequestUser(request);
  if (!decoded) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!isDecodedAdmin(decoded)) return NextResponse.json({ error: "Admin privileges are required to review listing requests." }, { status: 403 });

  const { requestId } = await context.params;
  if (!/^[A-Za-z0-9_-]{20,128}$/.test(requestId)) return NextResponse.json({ error: "Invalid request ID." }, { status: 400 });
  let payload: unknown;
  try { payload = await request.json(); } catch { return NextResponse.json({ error: "Invalid JSON request body." }, { status: 400 }); }
  const status = payload && typeof payload === "object" && "status" in payload ? payload.status : null;
  if (typeof status !== "string" || !VALID_STATUSES.has(status)) return NextResponse.json({ error: "Status must be open, in_review, resolved, or declined." }, { status: 400 });

  try {
    const ref = getAdminDb().collection(REQUESTS).doc(requestId);
    const snapshot = await ref.get();
    if (!snapshot.exists) return NextResponse.json({ error: "Listing request not found." }, { status: 404 });
    await ref.update({
      status,
      reviewedBy: decoded.uid,
      reviewedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });
    return NextResponse.json({ id: requestId, status, reviewedBy: decoded.uid });
  } catch (error) {
    return internalErrorResponse("Could not update listing request:", "Could not update listing request.", error);
  }
}
