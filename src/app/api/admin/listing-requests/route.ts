import { NextResponse, type NextRequest } from "next/server";
import { internalErrorResponse } from "@/lib/api-error";
import { getAdminDb } from "@/lib/firebase/admin";
import { isDecodedAdmin, verifyRequestUser } from "@/lib/firebase/request-auth";
import { isFirestoreConfigured } from "@/lib/apps/queries";
import { COLLECTIONS } from "@/types";

export const runtime = "nodejs";
const REQUESTS = "listingRequests";

function toIso(value: unknown): string | null {
  if (value && typeof value === "object" && "toDate" in value && typeof value.toDate === "function") return value.toDate().toISOString();
  if (value && typeof value === "object" && "seconds" in value && typeof value.seconds === "number") return new Date(value.seconds * 1000).toISOString();
  return typeof value === "string" ? value : null;
}

export async function GET(request: NextRequest) {
  if (!isFirestoreConfigured()) return NextResponse.json({ error: "Firebase is not configured on this server." }, { status: 503 });
  const decoded = await verifyRequestUser(request);
  if (!decoded) return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  if (!isDecodedAdmin(decoded)) return NextResponse.json({ error: "Admin privileges are required to view listing requests." }, { status: 403 });

  try {
    const db = getAdminDb();
    const snapshot = await db.collection(REQUESTS).orderBy("createdAt", "desc").limit(100).get();
    const requests = await Promise.all(snapshot.docs.map(async (doc) => {
      const data = doc.data();
      const app = await db.collection(COLLECTIONS.APPS).doc(String(data.appId ?? "")).get();
      const appData = app.data();
      return {
        id: doc.id,
        appId: String(data.appId ?? ""),
        appName: typeof appData?.name === "string" ? appData.name : null,
        appSlug: typeof appData?.slug === "string" ? appData.slug : null,
        uid: String(data.uid ?? ""),
        kind: data.kind === "removal" ? "removal" : "correction",
        message: String(data.message ?? ""),
        status: ["open", "in_review", "resolved", "declined"].includes(String(data.status)) ? data.status : "open",
        createdAt: toIso(data.createdAt),
        reviewedAt: toIso(data.reviewedAt),
      };
    }));
    return NextResponse.json({ requests });
  } catch (error) {
    return internalErrorResponse("Could not load listing requests:", "Could not load listing requests.", error);
  }
}
