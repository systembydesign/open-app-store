import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { isDecodedAdmin, verifyRequestUser } from "@/lib/firebase/request-auth";
import { isFirestoreConfigured } from "@/lib/apps/queries";
import { normalizeAppDoc } from "@/lib/developer";
import { appModerationSchema, COLLECTIONS } from "@/types";

interface RouteContext {
  params: Promise<{ appId: string }>;
}

async function handleModerate(request: NextRequest, context: RouteContext) {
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
      { error: "Admin privileges are required to moderate apps." },
      { status: 403 },
    );
  }

  const { appId } = await context.params;
  const cleanAppId = appId.trim();
  if (!cleanAppId || cleanAppId.length > 128) {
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

  const parsed = appModerationSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error: "Invalid moderation payload.",
        details: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  try {
    const db = getAdminDb();
    const appRef = db.collection(COLLECTIONS.APPS).doc(cleanAppId);
    const snapshot = await appRef.get();

    if (!snapshot.exists) {
      return NextResponse.json({ error: "App not found." }, { status: 404 });
    }

    const existing = snapshot.data() as Record<string, unknown>;
    const normalizedNote =
      parsed.data.moderationNote && parsed.data.moderationNote.trim().length > 0
        ? parsed.data.moderationNote.trim()
        : null;

    // Non-approved apps can never remain featured.
    const nextFeatured =
      parsed.data.status === "approved"
        ? (parsed.data.featured ?? Boolean(existing.featured))
        : false;

    const now = Timestamp.now();
    const updates = {
      status: parsed.data.status,
      moderationNote: normalizedNote,
      featured: nextFeatured,
      updatedAt: now,
    };

    await appRef.update(updates);

    const updatedApp = normalizeAppDoc(cleanAppId, {
      ...existing,
      ...updates,
    });

    try {
      revalidatePath("/");
      revalidatePath("/browse");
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
            : "Failed to update app moderation status.",
      },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
  return handleModerate(request, context);
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  return handleModerate(request, context);
}
