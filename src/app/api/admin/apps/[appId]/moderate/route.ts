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
import { appRevision, STALE_REVISION_MESSAGE } from "@/lib/apps/revision";
import { isSlugAvailable, SLUG_TAKEN_MESSAGE } from "@/lib/apps/slugs";
import { normalizeAppDoc } from "@/lib/developer";
import { checkPwaApp } from "@/lib/pwa-parser";
import {
  appModerationSchema,
  appPlatformsSchema,
  appSlugSchema,
  appSubmissionSchema,
  COLLECTIONS,
} from "@/types";
import { z } from "zod";

const publishableSchema = z.object({
  slug: appSlugSchema,
  platforms: appPlatformsSchema,
  screenshots: appSubmissionSchema.shape.screenshots,
});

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

    const reviewed = snapshot.data() as Record<string, unknown>;
    if (appRevision(reviewed) !== parsed.data.revision) {
      return NextResponse.json({ error: STALE_REVISION_MESSAGE }, { status: 409 });
    }

    const approving = parsed.data.status === "approved";
    if (approving && !publishableSchema.safeParse(reviewed).success) {
      return NextResponse.json(
        { error: "This listing has an invalid slug, platform link, or screenshot and cannot be published." },
        { status: 422 },
      );
    }

    // Network checks run outside the transaction; the revision ties them to it.
    let pwaCheck: Awaited<ReturnType<typeof checkPwaApp>> | undefined;
    if (approving && reviewed.status !== "approved") {
      const platforms = reviewed.platforms as { pwa?: { url?: unknown } } | undefined;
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

    const result = await db.runTransaction(async (tx) => {
      const current = await tx.get(appRef);
      if (!current.exists) {
        return { error: "App not found.", status: 404 };
      }
      const existing = current.data() as Record<string, unknown>;
      if (appRevision(existing) !== parsed.data.revision) {
        return { error: STALE_REVISION_MESSAGE, status: 409 };
      }

      // Non-approved apps can never remain featured.
      const nextFeatured = approving
        ? (parsed.data.featured ?? Boolean(existing.featured))
        : false;
      const wasFeaturedApproved =
        existing.status === "approved" && Boolean(existing.featured);

      if (nextFeatured && !wasFeaturedApproved) {
        const featuredSnapshot = await tx.get(
          db.collection(COLLECTIONS.APPS).where("featured", "==", true),
        );
        const featuredApps = featuredSnapshot.docs.map((doc) => {
          const app = normalizeAppDoc(doc.id, doc.data() as Record<string, unknown>);
          return { id: app.id, status: app.status, featured: app.featured };
        });
        if (!canPromoteAppToHero(featuredApps, cleanAppId).allowed) {
          return { error: HERO_GALLERY_FULL_MESSAGE, status: 409 };
        }
      }

      const slug = String(existing.slug);
      if (approving && !(await isSlugAvailable(db, tx, slug, cleanAppId))) {
        return { error: SLUG_TAKEN_MESSAGE, status: 409 };
      }

      const updates = {
        status: parsed.data.status,
        moderationNote: normalizedNote,
        featured: nextFeatured,
        updatedAt: Timestamp.now(),
      };
      tx.update(appRef, updates);
      if (approving) {
        tx.set(db.collection(COLLECTIONS.SLUGS).doc(slug), { appId: cleanAppId });
      }

      const saved = { ...existing, ...updates };
      return {
        app: { ...normalizeAppDoc(cleanAppId, saved), revision: appRevision(saved) },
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
