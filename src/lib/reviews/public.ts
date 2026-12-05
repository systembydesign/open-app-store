import { createHash } from "node:crypto";
import type { PublicReview, Review } from "@/types";
import { reviewDisplayName } from "./display-name";

/** The stored review ID contains the author's account ID, so it is hashed. */
export function toPublicReview(review: Review): PublicReview {
  return {
    id: createHash("sha256").update(review.id).digest("base64url").slice(0, 32),
    userDisplayName: reviewDisplayName(review.userDisplayName),
    rating: review.rating,
    body: review.body,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  };
}
