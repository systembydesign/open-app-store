import { z } from "zod";

export const reviewSubmissionPayloadSchema = z.object({
  rating: z.number().int().min(1).max(5),
  body: z.string().trim().max(2000).default(""),
  userDisplayName: z.string().trim().min(1).max(80).optional(),
});

export type ReviewSubmissionPayload = z.infer<
  typeof reviewSubmissionPayloadSchema
>;

export interface RatingAggregate {
  ratingAvg: number;
  ratingCount: number;
}

export type RatingDistribution = Record<1 | 2 | 3 | 4 | 5, number>;

/**
 * Deterministic composite review document ID ensuring strictly one review per
 * user per app.
 */
export function makeReviewId(appId: string, userId: string): string {
  const cleanAppId = appId.trim();
  const cleanUserId = userId.trim();
  if (!cleanAppId || !cleanUserId) {
    throw new Error("Both appId and userId are required to build a review ID.");
  }
  return `${cleanAppId}_${cleanUserId}`;
}

/**
 * Rounds an average rating to 2 decimal places and clamps to [0, 5].
 */
export function roundRatingAvg(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  const clamped = Math.min(5, Math.max(0, value));
  return Math.round(clamped * 100) / 100;
}

export function computeRatingAfterCreate(
  currentAvg: number,
  currentCount: number,
  newRating: number,
): RatingAggregate {
  const safeCount = Math.max(0, Math.floor(currentCount));
  const safeAvg = safeCount === 0 ? 0 : Math.min(5, Math.max(0, currentAvg));
  const nextCount = safeCount + 1;
  const total = safeAvg * safeCount + newRating;
  return {
    ratingAvg: roundRatingAvg(total / nextCount),
    ratingCount: nextCount,
  };
}

export function computeRatingAfterUpdate(
  currentAvg: number,
  currentCount: number,
  oldRating: number,
  newRating: number,
): RatingAggregate {
  const safeCount = Math.max(1, Math.floor(currentCount));
  const safeAvg = Math.min(5, Math.max(0, currentAvg));
  const total = safeAvg * safeCount - oldRating + newRating;
  return {
    ratingAvg: roundRatingAvg(total / safeCount),
    ratingCount: safeCount,
  };
}

export function computeRatingAfterDelete(
  currentAvg: number,
  currentCount: number,
  removedRating: number,
): RatingAggregate {
  const safeCount = Math.max(0, Math.floor(currentCount));
  if (safeCount <= 1) {
    return {
      ratingAvg: 0,
      ratingCount: 0,
    };
  }
  const safeAvg = Math.min(5, Math.max(0, currentAvg));
  const nextCount = safeCount - 1;
  const total = safeAvg * safeCount - removedRating;
  return {
    ratingAvg: roundRatingAvg(total / nextCount),
    ratingCount: nextCount,
  };
}

export function computeRatingDistribution(ratings: number[]): RatingDistribution {
  const distribution: RatingDistribution = {
    1: 0,
    2: 0,
    3: 0,
    4: 0,
    5: 0,
  };

  for (const rating of ratings) {
    if (
      Number.isInteger(rating) &&
      rating >= 1 &&
      rating <= 5
    ) {
      distribution[rating as 1 | 2 | 3 | 4 | 5] += 1;
    }
  }

  return distribution;
}

export function computeRatingSummaryFromRatings(ratings: number[]): {
  ratingAvg: number;
  ratingCount: number;
  distribution: RatingDistribution;
} {
  const validRatings = ratings.filter(
    (rating) => Number.isInteger(rating) && rating >= 1 && rating <= 5,
  );
  const distribution = computeRatingDistribution(validRatings);
  if (validRatings.length === 0) {
    return {
      ratingAvg: 0,
      ratingCount: 0,
      distribution,
    };
  }
  const sum = validRatings.reduce((acc, value) => acc + value, 0);
  return {
    ratingAvg: roundRatingAvg(sum / validRatings.length),
    ratingCount: validRatings.length,
    distribution,
  };
}
