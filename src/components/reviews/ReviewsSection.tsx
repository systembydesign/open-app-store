"use client";

import { useMemo, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Loader2, MessageSquare, Pencil, Trash2, User } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { formatRatingSummary } from "@/lib/apps";
import { getUserInitials, resolveUserDisplayName } from "@/lib/auth";
import { computeRatingDistribution } from "@/lib/reviews/rating";
import type { Review, TimestampValue } from "@/types";
import { StarRatingDisplay, StarRatingInput } from "./StarRating";

interface ReviewsSectionProps {
  appId: string;
  appName: string;
  initialRatingAvg: number;
  initialRatingCount: number;
  initialReviews: Review[];
}

function formatReviewDate(value: TimestampValue): string {
  const date =
    typeof value === "string"
      ? new Date(value)
      : value instanceof Date
        ? value
        : typeof value.toDate === "function"
          ? value.toDate()
          : new Date(value.seconds * 1000);

  if (Number.isNaN(date.getTime()) || date.getTime() === 0) {
    return "Just now";
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function ReviewsSection({
  appId,
  appName,
  initialRatingAvg,
  initialRatingCount,
  initialReviews,
}: ReviewsSectionProps) {
  const router = useRouter();
  const { user, openAuthModal, getIdToken } = useAuth();

  const [reviews, setReviews] = useState<Review[]>(initialReviews);
  const [ratingAvg, setRatingAvg] = useState<number>(initialRatingAvg);
  const [ratingCount, setRatingCount] = useState<number>(initialRatingCount);

  const ownReview = useMemo(
    () => (user ? reviews.find((review) => review.userId === user.uid) ?? null : null),
    [reviews, user],
  );

  const [isEditing, setIsEditing] = useState<boolean>(false);
  const [rating, setRating] = useState<number>(5);
  const [body, setBody] = useState<string>("");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [confirmDelete, setConfirmDelete] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const distribution = useMemo(
    () => computeRatingDistribution(reviews.map((item) => item.rating)),
    [reviews],
  );

  const distributionTotal = reviews.length;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      openAuthModal(`Sign in to rate and review ${appName}.`);
      return;
    }

    setError(null);
    setStatusMessage(null);

    if (rating < 1 || rating > 5) {
      setError("Please select a star rating between 1 and 5.");
      return;
    }

    setSubmitting(true);
    try {
      const token = await getIdToken();
      if (!token) {
        setError("Your session expired. Please sign in again.");
        return;
      }

      const response = await fetch(
        `/api/apps/${encodeURIComponent(appId)}/reviews`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            rating,
            body: body.trim(),
            userDisplayName: resolveUserDisplayName(user),
          }),
        },
      );

      const data = (await response.json()) as {
        review?: Review;
        ratingAvg?: number;
        ratingCount?: number;
        error?: string;
      };

      if (!response.ok || !data.review) {
        setError(data.error ?? "Unable to save your review right now.");
        return;
      }

      const savedReview = data.review;
      setReviews((prev) => {
        const filtered = prev.filter((item) => item.id !== savedReview.id);
        return [savedReview, ...filtered];
      });
      if (typeof data.ratingAvg === "number") {
        setRatingAvg(data.ratingAvg);
      }
      if (typeof data.ratingCount === "number") {
        setRatingCount(data.ratingCount);
      }
      setIsEditing(false);
      setStatusMessage(ownReview ? "Review updated." : "Review published.");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Network error while saving your review.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete() {
    if (!user || !ownReview) {
      return;
    }
    setError(null);
    setStatusMessage(null);
    setDeleting(true);

    try {
      const token = await getIdToken();
      if (!token) {
        setError("Your session expired. Please sign in again.");
        return;
      }

      const response = await fetch(
        `/api/apps/${encodeURIComponent(appId)}/reviews`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      const data = (await response.json()) as {
        deleted?: boolean;
        ratingAvg?: number;
        ratingCount?: number;
        error?: string;
      };

      if (!response.ok) {
        setError(data.error ?? "Unable to delete your review.");
        return;
      }

      setReviews((prev) => prev.filter((item) => item.id !== ownReview.id));
      if (typeof data.ratingAvg === "number") {
        setRatingAvg(data.ratingAvg);
      }
      if (typeof data.ratingCount === "number") {
        setRatingCount(data.ratingCount);
      }
      setConfirmDelete(false);
      setIsEditing(false);
      setRating(5);
      setBody("");
      setStatusMessage("Review deleted.");
      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Network error while deleting your review.",
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <section
      aria-labelledby="reviews-heading"
      data-slot="ratings-reviews"
      className="space-y-8"
    >
      <div className="flex items-baseline justify-between border-b border-hairline pb-3">
        <h2
          id="reviews-heading"
          className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted"
        >
          Ratings &amp; Reviews
        </h2>
        <span className="font-mono text-xs text-ink-muted">
          {formatRatingSummary(ratingAvg, ratingCount)}
        </span>
      </div>

      {/* Summary + Distribution */}
      <div className="grid gap-8 lg:grid-cols-[0.85fr_1.5fr]">
        <div className="gallery-card flex flex-col justify-between gap-6 rounded-3xl p-6">
          <div className="space-y-2">
            <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
              Average Rating
            </p>
            <div className="flex items-baseline gap-3">
              <span className="font-serif text-5xl font-normal tracking-tight text-ink">
                {ratingCount > 0 ? ratingAvg.toFixed(1) : "—"}
              </span>
              <span className="text-xs text-ink-muted">out of 5</span>
            </div>
            <StarRatingDisplay rating={ratingAvg} size="md" />
            <p className="text-xs text-ink-secondary">
              {ratingCount === 0
                ? "No ratings yet"
                : `${ratingCount} ${ratingCount === 1 ? "rating" : "ratings"}`}
            </p>
          </div>

          <div className="space-y-2 border-t border-hairline pt-4">
            {([5, 4, 3, 2, 1] as const).map((star) => {
              const count = distribution[star];
              const pct =
                distributionTotal > 0
                  ? Math.round((count / distributionTotal) * 100)
                  : 0;
              return (
                <div key={star} className="flex items-center gap-3 text-xs">
                  <span className="w-8 shrink-0 font-mono text-[11px] text-ink-muted">
                    {star} ★
                  </span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-subtle">
                    <div
                      className="h-full rounded-full bg-accent transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <span className="w-7 shrink-0 text-right font-mono text-[11px] text-ink-muted">
                    {count}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Review Composer / Own Review Card */}
        <div className="gallery-card rounded-3xl p-6 sm:p-7">
          {!user ? (
            <div className="flex h-full flex-col justify-between gap-6">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 text-sm font-medium text-ink">
                  <MessageSquare
                    className="h-4 w-4 text-ink-muted"
                    aria-hidden="true"
                  />
                  <span>Share your experience with {appName}</span>
                </div>
                <p className="max-w-lg text-sm leading-relaxed text-ink-secondary">
                  Sign in to leave a 1–5 star rating and an optional short
                  review. One review per member keeps the signal high.
                </p>
              </div>
              <div>
                <button
                  type="button"
                  onClick={() =>
                    openAuthModal(`Sign in to rate and review ${appName}.`)
                  }
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-xs font-medium text-accent-foreground transition-opacity hover:opacity-90"
                >
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign in to write a review</span>
                </button>
              </div>
            </div>
          ) : ownReview && !isEditing ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-hairline pb-3">
                <div className="space-y-1">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
                    Your Review
                  </p>
                  <div className="flex items-center gap-2.5">
                    <StarRatingDisplay rating={ownReview.rating} size="md" />
                    <span className="font-mono text-xs text-ink-muted">
                      {formatReviewDate(ownReview.updatedAt)}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setRating(ownReview.rating);
                      setBody(ownReview.body);
                      setIsEditing(true);
                      setError(null);
                      setStatusMessage(null);
                      setConfirmDelete(false);
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-full border border-hairline-strong px-3 text-xs font-medium text-ink transition-colors hover:bg-subtle"
                  >
                    <Pencil className="h-3 w-3" aria-hidden="true" />
                    <span>Edit</span>
                  </button>

                  {confirmDelete ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={deleting}
                        onClick={handleDelete}
                        className="inline-flex h-8 items-center gap-1 rounded-full bg-red-600 px-3 text-xs font-medium text-white hover:opacity-90 disabled:opacity-55"
                      >
                        {deleting ? (
                          <Loader2
                            className="h-3 w-3 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>Confirm</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDelete(false)}
                        className="inline-flex h-8 items-center rounded-full border border-hairline px-3 text-xs text-ink-secondary hover:text-ink"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-full border border-hairline px-3 text-xs font-medium text-ink-secondary transition-colors hover:border-red-500/40 hover:text-red-600 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      <span>Delete</span>
                    </button>
                  )}
                </div>
              </div>

              {ownReview.body ? (
                <p className="text-sm leading-relaxed text-ink-secondary">
                  {ownReview.body}
                </p>
              ) : (
                <p className="text-xs italic text-ink-muted">
                  Rating only — click Edit to add written notes.
                </p>
              )}

              {statusMessage && (
                <p
                  role="status"
                  className="font-mono text-xs text-oss-fg"
                >
                  {statusMessage}
                </p>
              )}
              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300"
                >
                  {error}
                </p>
              )}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
                  {ownReview ? "Edit Your Review" : `Rate ${appName}`}
                </p>
                {ownReview && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsEditing(false);
                      setRating(ownReview.rating);
                      setBody(ownReview.body);
                      setError(null);
                    }}
                    className="text-xs text-ink-secondary hover:text-ink"
                  >
                    Cancel
                  </button>
                )}
              </div>

              <StarRatingInput
                value={rating}
                onChange={setRating}
                disabled={submitting}
              />

              <div className="space-y-1.5">
                <label
                  htmlFor="review-body"
                  className="block text-xs font-medium text-ink-secondary"
                >
                  Review <span className="text-ink-muted">(optional)</span>
                </label>
                <textarea
                  id="review-body"
                  rows={3}
                  maxLength={2000}
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  placeholder={`What stands out about ${appName}?`}
                  className="w-full resize-y rounded-2xl border border-hairline-strong bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
                />
                <div className="flex justify-end font-mono text-[11px] text-ink-muted">
                  {body.length}/2000
                </div>
              </div>

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300"
                >
                  {error}
                </p>
              )}
              {statusMessage && (
                <p role="status" className="font-mono text-xs text-oss-fg">
                  {statusMessage}
                </p>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-xs font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {submitting && (
                    <Loader2
                      className="h-3.5 w-3.5 animate-spin"
                      aria-hidden="true"
                    />
                  )}
                  <span>{ownReview ? "Save Changes" : "Publish Review"}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>

      {/* Reviews List */}
      {reviews.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-hairline-strong bg-surface/60 px-8 py-10 text-center">
          <p className="text-sm text-ink-secondary">
            No written reviews yet for {appName}. Be the first to share your
            thoughts.
          </p>
        </div>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {reviews.map((review) => {
            const isOwn = user?.uid === review.userId;
            return (
              <li
                key={review.id}
                className="gallery-card flex flex-col justify-between gap-4 rounded-2xl p-6"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-hairline bg-subtle font-mono text-[11px] font-medium text-ink"
                      >
                        {getUserInitials(review.userDisplayName)}
                      </span>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-medium text-ink">
                            {review.userDisplayName}
                          </p>
                          {isOwn && (
                            <span className="rounded-full bg-subtle px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                              You
                            </span>
                          )}
                        </div>
                        <p className="font-mono text-[11px] text-ink-muted">
                          {formatReviewDate(review.createdAt)}
                        </p>
                      </div>
                    </div>

                    <StarRatingDisplay rating={review.rating} />
                  </div>

                  {review.body && (
                    <p className="text-sm leading-relaxed text-ink-secondary">
                      {review.body}
                    </p>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
