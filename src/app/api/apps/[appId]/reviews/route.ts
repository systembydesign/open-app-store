import { NextResponse, type NextRequest } from "next/server";
import { Timestamp, type Transaction } from "firebase-admin/firestore";
import { internalErrorResponse } from "@/lib/api-error";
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
  toPublicReview,
} from "@/lib/reviews";
import { consumeQuota, REVIEW_WRITE_LIMIT } from "@/lib/rate-limit";
import { COLLECTIONS, reviewInputSchema, type Review } from "@/types";

interface RouteContext {
  params: Promise<{ appId: string }>;
}

// Match the canonical Firestore document ID pattern used across claims and storage rules
// to block path traversal segments (".", "..") before querying Firestore.
const APP_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

function parseAppId(rawAppId: string): string | null {
  const clean = rawAppId.trim();
  return APP_ID_PATTERN.test(clean) ? clean : null;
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

/** Returns a response only when the user may not write another review now. */
async function reviewWriteLimited(uid: string): Promise<NextResponse | null> {
  try {
    const quota = await consumeQuota(REVIEW_WRITE_LIMIT, uid);
    if (quota.allowed) return null;
    return NextResponse.json(
      { error: "Too many review changes. Try again in a few minutes." },
      { status: 429, headers: { "Retry-After": String(quota.retryAfterSeconds) } },
    );
  } catch (error) {
    console.error("Review rate limit check failed", error);
    return NextResponse.json(
      { error: "Reviews are temporarily unavailable." },
      { status: 503 },
    );
  }
}

/**
 * Public reviews. A signed-in caller also gets their own review as `ownReview`,
 * which is how the client recognizes it without seeing account IDs.
 */
export async function GET(request: NextRequest, context: RouteContext) {
  const { appId } = await context.params;
  const cleanAppId = parseAppId(appId);
  if (!cleanAppId) {
    return NextResponse.json({ error: "Invalid app ID." }, { status: 400 });
  }

  if (!isFirestoreConfigured()) {
    return NextResponse.json({
      reviews: [],
      ownReview: null,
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

    const viewer = await verifyRequestUser(request);
    let ownReview = null;
    if (viewer) {
      const reviewId = makeReviewId(cleanAppId, viewer.uid);
      const snap = await db.collection(COLLECTIONS.REVIEWS).doc(reviewId).get();
      if (snap.exists) {
        ownReview = toPublicReview(normalizeReviewDoc(reviewId, snap.data() ?? {}));
      }
    }
    // Admins need the account ID to remove another member's review.
    const withAuthor = viewer !== null && isDecodedAdmin(viewer);

    return NextResponse.json({
      reviews: reviews.map((review) => ({
        ...toPublicReview(review),
        ...(withAuthor ? { userId: review.userId } : {}),
      })),
      ownReview,
      ratingAvg: typeof appData.ratingAvg === "number" ? appData.ratingAvg : 0,
      ratingCount:
        typeof appData.ratingCount === "number" ? appData.ratingCount : 0,
      source: "firestore",
    });
  } catch (error) {
    return internalErrorResponse("Failed to load reviews:", "Failed to load reviews.", error);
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
  const cleanAppId = parseAppId(appId);
  if (!cleanAppId) {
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

  const limited = await reviewWriteLimited(decoded.uid);
  if (limited) return limited;

  try {
    const db = getAdminDb();
    const appRef = db.collection(COLLECTIONS.APPS).doc(cleanAppId);
    const reviewId = makeReviewId(cleanAppId, decoded.uid);
    const reviewRef = db.collection(COLLECTIONS.REVIEWS).doc(reviewId);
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
      review: toPublicReview(result.review),
      ratingAvg: result.ratingAvg,
      ratingCount: result.ratingCount,
    });
  } catch (error) {
    return internalErrorResponse("Failed to save review:", "Failed to save review.", error);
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
  const cleanAppId = parseAppId(appId);
  if (!cleanAppId) {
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

  if (!isDecodedAdmin(decoded)) {
    const limited = await reviewWriteLimited(decoded.uid);
    if (limited) return limited;
  }

  try {
    const db = getAdminDb();
    const appRef = db.collection(COLLECTIONS.APPS).doc(cleanAppId);
    const reviewId = makeReviewId(cleanAppId, requestedUserId || decoded.uid);
    const reviewRef = db.collection(COLLECTIONS.REVIEWS).doc(reviewId);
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
      ratingAvg: result.ratingAvg,
      ratingCount: result.ratingCount,
    });
  } catch (error) {
    return internalErrorResponse("Failed to delete review:", "Failed to delete review.", error);
  }
}
