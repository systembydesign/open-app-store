import { revalidatePath } from "next/cache";
import { NextResponse, type NextRequest } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { isDecodedAdmin, verifyRequestUser } from "@/lib/firebase/request-auth";
import {
  canPromoteAppToHero,
  HERO_GALLERY_FULL_MESSAGE,
} from "@/lib/apps/filters";
import { isFirestoreConfigured } from "@/lib/apps/queries";
import { normalizeAppDoc } from "@/lib/developer";
import { checkPwaApp } from "@/lib/pwa-parser";
import { appModerationSchema, COLLECTIONS, type AppRecord } from "@/types";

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
    let pwaCheck: Awaited<ReturnType<typeof checkPwaApp>> | undefined;
    if (parsed.data.status === "approved" && existing.status !== "approved") {
      const platforms = existing.platforms as { pwa?: { url?: unknown } } | undefined;
      if (typeof platforms?.pwa?.url === "string") {
        pwaCheck = await checkPwaApp(platforms.pwa.url);
        if (!pwaCheck.passed) {
          return NextResponse.json({
            error: "PWA checks found blocking issues. Review the results before publishing.",
            pwaCheck,
          }, { status: 422 });
        }
      }
    }
    const normalizedNote =
      parsed.data.moderationNote && parsed.data.moderationNote.trim().length > 0
        ? parsed.data.moderationNote.trim()
        : null;

    // Non-approved apps can never remain featured.
    const nextFeatured =
      parsed.data.status === "approved"
        ? (parsed.data.featured ?? Boolean(existing.featured))
        : false;

    const wasFeaturedApproved =
      existing.status === "approved" && Boolean(existing.featured);

    if (nextFeatured && !wasFeaturedApproved) {
      const featuredSnapshot = await db
        .collection(COLLECTIONS.APPS)
        .where("featured", "==", true)
        .get();

      const featuredApps = featuredSnapshot.docs.map((doc) => {
        const data = doc.data() as Record<string, unknown>;
        return {
          id: doc.id,
          status:
            data.status === "approved" ||
            data.status === "pending" ||
            data.status === "rejected"
              ? data.status
              : "pending",
          featured: Boolean(data.featured),
        } as Pick<AppRecord, "id" | "status" | "featured">;
      });

      const heroCheck = canPromoteAppToHero(featuredApps, cleanAppId);
      if (!heroCheck.allowed) {
        return NextResponse.json(
          { error: HERO_GALLERY_FULL_MESSAGE },
          { status: 409 },
        );
      }
    }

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
      revalidatePath("/lists");
      if (updatedApp.slug) {
        revalidatePath(`/apps/${updatedApp.slug}`);
      }
    } catch {
      // Ignore revalidation errors outside of Next.js runtime (e.g., tests).
    }

    return NextResponse.json({ app: updatedApp, ...(pwaCheck ? { pwaCheck } : {}) });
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
