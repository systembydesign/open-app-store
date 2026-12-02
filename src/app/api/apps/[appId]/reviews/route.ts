import { NextResponse, type NextRequest } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { isFirestoreConfigured } from "@/lib/apps/queries";
import { resolveUserDisplayName } from "@/lib/auth";
import {
  computeRatingAfterCreate,
  computeRatingAfterDelete,
  computeRatingAfterUpdate,
  getReviewsForApp,
  makeReviewId,
  normalizeReviewDoc,
  reviewSubmissionPayloadSchema,
} from "@/lib/reviews";
import { COLLECTIONS, reviewInputSchema, type Review } from "@/types";

interface RouteContext {
  params: Promise<{ appId: string }>;
}

function extractBearerToken(request: NextRequest): string | null {
  const header = request.headers.get("authorization");
  if (!header) {
    return null;
  }
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() || null;
}

async function verifyRequestUser(request: NextRequest) {
  const token = extractBearerToken(request);
  if (!token) {
    return null;
  }
  try {
    return await getAdminAuth().verifyIdToken(token);
  } catch {
    return null;
  }
}

export async function GET(_request: NextRequest, context: RouteContext) {
  const { appId } = await context.params;
  const cleanAppId = appId.trim();
  if (!cleanAppId || cleanAppId.length > 128) {
    return NextResponse.json({ error: "Invalid app ID." }, { status: 400 });
  }

  if (!isFirestoreConfigured()) {
    return NextResponse.json({
      reviews: [],
      ratingAvg: 0,
      ratingCount: 0,
      source: "sample",
    });
  }

  try {
    const db = getAdminDb();
    const appSnap = await db.collection(COLLECTIONS.APPS).doc(cleanAppId).get();
    if (!appSnap.exists || appSnap.data()?.status !== "approved") {
      return NextResponse.json({ error: "App not found." }, { status: 404 });
    }

    const appData = appSnap.data() ?? {};
    const reviews = await getReviewsForApp(cleanAppId);

    return NextResponse.json({
      reviews,
      ratingAvg: typeof appData.ratingAvg === "number" ? appData.ratingAvg : 0,
      ratingCount:
        typeof appData.ratingCount === "number" ? appData.ratingCount : 0,
      source: "firestore",
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to load reviews.",
      },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest, context: RouteContext) {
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

  const payloadResult = reviewSubmissionPayloadSchema.safeParse(rawBody);
  if (!payloadResult.success) {
    return NextResponse.json(
      {
        error: "Invalid review input.",
        details: payloadResult.error.flatten(),
      },
      { status: 400 },
    );
  }

  const displayName = resolveUserDisplayName(
    {
      displayName: typeof decoded.name === "string" ? decoded.name : null,
      email: typeof decoded.email === "string" ? decoded.email : null,
    },
    payloadResult.data.userDisplayName,
  );

  const validatedReview = reviewInputSchema.safeParse({
    appId: cleanAppId,
    userDisplayName: displayName,
    rating: payloadResult.data.rating,
    body: payloadResult.data.body,
  });

  if (!validatedReview.success) {
    return NextResponse.json(
      {
        error: "Invalid review input.",
        details: validatedReview.error.flatten(),
      },
      { status: 400 },
    );
  }

  const db = getAdminDb();
  const appRef = db.collection(COLLECTIONS.APPS).doc(cleanAppId);
  const reviewId = makeReviewId(cleanAppId, decoded.uid);
  const reviewRef = db.collection(COLLECTIONS.REVIEWS).doc(reviewId);

  try {
    const result = await db.runTransaction(async (tx) => {
      const [appSnap, reviewSnap] = await Promise.all([
        tx.get(appRef),
        tx.get(reviewRef),
      ]);

      if (!appSnap.exists || appSnap.data()?.status !== "approved") {
        return { kind: "not_found" as const };
      }

      const appData = appSnap.data() ?? {};
      const currentAvg =
        typeof appData.ratingAvg === "number" ? appData.ratingAvg : 0;
      const currentCount =
        typeof appData.ratingCount === "number" ? appData.ratingCount : 0;
      const now = Timestamp.now();

      let nextAggregate: { ratingAvg: number; ratingCount: number };
      let savedReview: Review;

      if (reviewSnap.exists) {
        const existingData = reviewSnap.data() ?? {};
        const oldRating =
          typeof existingData.rating === "number"
            ? existingData.rating
            : validatedReview.data.rating;

        nextAggregate = computeRatingAfterUpdate(
          currentAvg,
          currentCount,
          oldRating,
          validatedReview.data.rating,
        );

        const updatedFields = {
          userDisplayName: validatedReview.data.userDisplayName,
          rating: validatedReview.data.rating,
          body: validatedReview.data.body,
          updatedAt: now,
        };

        tx.update(reviewRef, updatedFields);
        tx.update(appRef, {
          ratingAvg: nextAggregate.ratingAvg,
          ratingCount: nextAggregate.ratingCount,
          updatedAt: now,
        });

        savedReview = normalizeReviewDoc(reviewId, {
          ...existingData,
          ...updatedFields,
        });
      } else {
        nextAggregate = computeRatingAfterCreate(
          currentAvg,
          currentCount,
          validatedReview.data.rating,
        );

        const newReviewDoc = {
          appId: cleanAppId,
          userId: decoded.uid,
          userDisplayName: validatedReview.data.userDisplayName,
          rating: validatedReview.data.rating,
          body: validatedReview.data.body,
          createdAt: now,
          updatedAt: now,
        };

        tx.set(reviewRef, newReviewDoc);
        tx.update(appRef, {
          ratingAvg: nextAggregate.ratingAvg,
          ratingCount: nextAggregate.ratingCount,
          updatedAt: now,
        });

        savedReview = normalizeReviewDoc(reviewId, newReviewDoc);
      }

      return {
        kind: "ok" as const,
        review: savedReview,
        ratingAvg: nextAggregate.ratingAvg,
        ratingCount: nextAggregate.ratingCount,
      };
    });

    if (result.kind === "not_found") {
      return NextResponse.json({ error: "App not found." }, { status: 404 });
    }

    return NextResponse.json({
      review: result.review,
      ratingAvg: result.ratingAvg,
      ratingCount: result.ratingCount,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to save review.",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest, context: RouteContext) {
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

  const { appId } = await context.params;
  const cleanAppId = appId.trim();
  if (!cleanAppId || cleanAppId.length > 128) {
    return NextResponse.json({ error: "Invalid app ID." }, { status: 400 });
  }

  const db = getAdminDb();
  const appRef = db.collection(COLLECTIONS.APPS).doc(cleanAppId);
  const reviewId = makeReviewId(cleanAppId, decoded.uid);
  const reviewRef = db.collection(COLLECTIONS.REVIEWS).doc(reviewId);

  try {
    const result = await db.runTransaction(async (tx) => {
      const [appSnap, reviewSnap] = await Promise.all([
        tx.get(appRef),
        tx.get(reviewRef),
      ]);

      if (!appSnap.exists) {
        return { kind: "app_not_found" as const };
      }
      if (!reviewSnap.exists) {
        return { kind: "review_not_found" as const };
      }

      const appData = appSnap.data() ?? {};
      const reviewData = reviewSnap.data() ?? {};
      const currentAvg =
        typeof appData.ratingAvg === "number" ? appData.ratingAvg : 0;
      const currentCount =
        typeof appData.ratingCount === "number" ? appData.ratingCount : 0;
      const removedRating =
        typeof reviewData.rating === "number" ? reviewData.rating : 0;

      const nextAggregate = computeRatingAfterDelete(
        currentAvg,
        currentCount,
        removedRating,
      );
      const now = Timestamp.now();

      tx.delete(reviewRef);
      tx.update(appRef, {
        ratingAvg: nextAggregate.ratingAvg,
        ratingCount: nextAggregate.ratingCount,
        updatedAt: now,
      });

      return {
        kind: "ok" as const,
        ratingAvg: nextAggregate.ratingAvg,
        ratingCount: nextAggregate.ratingCount,
      };
    });

    if (result.kind === "app_not_found") {
      return NextResponse.json({ error: "App not found." }, { status: 404 });
    }
    if (result.kind === "review_not_found") {
      return NextResponse.json({ error: "Review not found." }, { status: 404 });
    }

    return NextResponse.json({
      deleted: true,
      reviewId,
      ratingAvg: result.ratingAvg,
      ratingCount: result.ratingCount,
    });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to delete review.",
      },
      { status: 500 },
    );
  }
}
