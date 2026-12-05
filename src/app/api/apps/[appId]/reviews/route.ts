import { NextResponse, type NextRequest } from "next/server";
import { Timestamp, type Transaction } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { isDecodedAdmin, verifyRequestUser } from "@/lib/firebase/request-auth";
import { isFirestoreConfigured } from "@/lib/apps/queries";
import {
  computeRatingSummaryFromRatings,
  getReviewsForApp,
  makeReviewId,
  normalizeReviewDoc,
  reviewDisplayName,
  reviewSubmissionPayloadSchema,
} from "@/lib/reviews";
import { COLLECTIONS, reviewInputSchema, type Review } from "@/types";

interface RouteContext {
  params: Promise<{ appId: string }>;
}

/**
 * Recomputes the app aggregate from the stored reviews, replacing `reviewId`
 * with `rating` (or removing it when null). Never trusts the previous totals.
 */
async function nextAggregate(
  tx: Transaction,
  appId: string,
  reviewId: string,
  rating: number | null,
) {
  const stored = await tx.get(
    getAdminDb().collection(COLLECTIONS.REVIEWS).where("appId", "==", appId),
  );
  const ratings = stored.docs
    .filter((doc) => doc.id !== reviewId)
    .map((doc) => Number(doc.get("rating")));
  if (rating !== null) ratings.push(rating);
  const { ratingAvg, ratingCount } = computeRatingSummaryFromRatings(ratings);
  return { ratingAvg, ratingCount };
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

  const displayName = reviewDisplayName(decoded.name);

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

      const aggregate = await nextAggregate(tx, cleanAppId, reviewId, validatedReview.data.rating);
      const now = Timestamp.now();
      let savedReview: Review;

      if (reviewSnap.exists) {
        const updatedFields = {
          userDisplayName: validatedReview.data.userDisplayName,
          rating: validatedReview.data.rating,
          body: validatedReview.data.body,
          updatedAt: now,
        };

        tx.update(reviewRef, updatedFields);
        savedReview = normalizeReviewDoc(reviewId, {
          ...(reviewSnap.data() ?? {}),
          ...updatedFields,
        });
      } else {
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
        savedReview = normalizeReviewDoc(reviewId, newReviewDoc);
      }
      tx.update(appRef, { ...aggregate, updatedAt: now });

      return {
        kind: "ok" as const,
        review: savedReview,
        ...aggregate,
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

  // Admins may remove another member's review; everyone else only their own.
  const requestedUserId = request.nextUrl.searchParams.get("userId")?.trim();
  if (requestedUserId && requestedUserId !== decoded.uid && !isDecodedAdmin(decoded)) {
    return NextResponse.json({ error: "Admin privileges are required to remove this review." }, { status: 403 });
  }
  if (requestedUserId && (requestedUserId.length > 128 || requestedUserId.includes("/"))) {
    return NextResponse.json({ error: "Invalid user ID." }, { status: 400 });
  }

  const db = getAdminDb();
  const appRef = db.collection(COLLECTIONS.APPS).doc(cleanAppId);
  const reviewId = makeReviewId(cleanAppId, requestedUserId || decoded.uid);
  const reviewRef = db.collection(COLLECTIONS.REVIEWS).doc(reviewId);

  try {
    const result = await db.runTransaction(async (tx) => {
      const [appSnap, reviewSnap] = await Promise.all([
        tx.get(appRef),
        tx.get(reviewRef),
      ]);

      if (!reviewSnap.exists) {
        return { kind: "review_not_found" as const };
      }

      const aggregate = await nextAggregate(tx, cleanAppId, reviewId, null);
      tx.delete(reviewRef);
      // A review can outlive its app; it must still be removable.
      if (appSnap.exists) {
        tx.update(appRef, { ...aggregate, updatedAt: Timestamp.now() });
      }

      return { kind: "ok" as const, ...aggregate };
    });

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
