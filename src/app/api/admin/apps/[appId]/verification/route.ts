import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { isDecodedAdmin, verifyRequestUser } from "@/lib/firebase/request-auth";
import { isFirestoreConfigured } from "@/lib/apps/queries";
import { appRevision, STALE_REVISION_MESSAGE } from "@/lib/apps/revision";
import { normalizeAppDoc } from "@/lib/developer";
import { COLLECTIONS, ownerVerificationActionSchema } from "@/types";

export const runtime = "nodejs";

const VERIFICATION_EVENTS_COLLECTION = "ownerVerificationEvents";

interface RouteContext {
  params: Promise<{ appId: string }>;
}

async function handleOwnerVerification(
  request: NextRequest,
  context: RouteContext,
) {
  if (!isFirestoreConfigured()) {
    return NextResponse.json(
      { error: "Firebase is not configured on this server." },
      { status: 503 },
    );
  }

  const decoded = await verifyRequestUser(request);
  if (!decoded) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 },
    );
  }

  if (!isDecodedAdmin(decoded)) {
    return NextResponse.json(
      { error: "Admin privileges are required to manage owner verification." },
      { status: 403 },
    );
  }

  const { appId } = await context.params;
  const cleanAppId = appId.trim();
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(cleanAppId)) {
    return NextResponse.json({ error: "Invalid app ID." }, { status: 400 });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 },
    );
  }

  const parsed = ownerVerificationActionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ??
          "Invalid owner verification payload.",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    const db = getAdminDb();
    const appRef = db.collection(COLLECTIONS.APPS).doc(cleanAppId);
    const eventRef = db.collection(VERIFICATION_EVENTS_COLLECTION).doc();
    // Revalidate on every retry; verification and its audit event commit together.
    const result = await db.runTransaction(async (tx) => {
      const snapshot = await tx.get(appRef);

      if (!snapshot.exists) {
        return { error: "App not found.", status: 404 };
      }

      const existing = snapshot.data() as Record<string, unknown>;
      if (appRevision(existing) !== parsed.data.revision) {
        return { error: STALE_REVISION_MESSAGE, status: 409 };
      }
      const existingMethod =
        existing.ownerVerificationMethod === "dns" ||
        existing.ownerVerificationMethod === "manual"
          ? existing.ownerVerificationMethod
          : existing.ownerVerifiedAt &&
              typeof existing.ownerVerifiedDomain === "string"
            ? "dns"
            : null;

      if (parsed.data.action === "verify") {
        if (existing.ownerVerifiedAt && existingMethod === "dns") {
          return {
            error: "This listing already has DNS domain verification. Revoke existing verification first before applying manual review.",
            status: 409,
          };
        }
      } else if (!existing.ownerVerifiedAt) {
        return { error: "This listing is not currently verified.", status: 409 };
      }

      const now = Timestamp.now();
      const updates =
        parsed.data.action === "verify"
          ? {
              ownerVerifiedAt: now,
              ownerVerifiedDomain: null,
              ownerVerificationMethod: "manual" as const,
              ownerVerifiedBy: decoded.uid,
              ownerVerificationReason: parsed.data.reason,
              updatedAt: now,
            }
          : {
              ownerVerifiedAt: null,
              ownerVerifiedDomain: null,
              ownerVerificationMethod: null,
              ownerVerifiedBy: null,
              ownerVerificationReason: null,
              updatedAt: now,
            };

      tx.update(appRef, updates);

      tx.create(eventRef, {
        appId: cleanAppId,
        action: parsed.data.action,
        method: parsed.data.action === "verify" ? "manual" : existingMethod,
        reviewerUid: decoded.uid,
        reviewerEmail: typeof decoded.email === "string" ? decoded.email : null,
        reason: parsed.data.reason,
        previousVerifiedAt: existing.ownerVerifiedAt ?? null,
        previousVerifiedDomain:
          typeof existing.ownerVerifiedDomain === "string"
            ? existing.ownerVerifiedDomain
            : null,
        previousVerificationMethod: existingMethod,
        createdAt: FieldValue.serverTimestamp(),
      });

      return {
        app: {
          ...normalizeAppDoc(cleanAppId, { ...existing, ...updates }),
          revision: appRevision(existing),
        },
      };
    });
    if ("error" in result) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }
    const updatedApp = result.app;

    try {
      revalidatePath("/");
      revalidatePath("/browse");
      revalidatePath("/lists");
      if (updatedApp.slug) {
        revalidatePath(`/apps/${updatedApp.slug}`);
      }
    } catch {
      // Ignore revalidation errors outside of Next.js runtime (e.g., tests).
    }

    return NextResponse.json({ app: updatedApp });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to update owner verification.",
      },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  return handleOwnerVerification(request, context);
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  return handleOwnerVerification(request, context);
}
