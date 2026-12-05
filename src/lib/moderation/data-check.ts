import type { Firestore, QueryDocumentSnapshot } from "firebase-admin/firestore";
import { normalizePlatforms, normalizeScreenshots, stableStringify } from "@/lib/apps/content";
import { computeRatingSummaryFromRatings, isReservedDisplayName, makeReviewId } from "@/lib/reviews";
import { appPlatformsSchema, appSlugSchema, COLLECTIONS } from "@/types";

export interface ModerationDataReport {
  invalidListings: { appId: string; problems: string[] }[];
  duplicateSlugs: { slug: string; apps: { appId: string; status: string }[] }[];
  missingReservations: { slug: string; appId: string }[];
  ratingMismatches: { appId: string; stored: [number, number]; actual: [number, number] }[];
  suspiciousReviews: { reviewId: string; problems: string[] }[];
  /** Approved listings carrying extra trust; compare them with what was reviewed. */
  recheckByHand: { appId: string; slug: string; featured: boolean; verified: boolean; changedAt: string }[];
}

function listingProblems(data: Record<string, unknown>): string[] {
  const problems: string[] = [];
  if (!appSlugSchema.safeParse(data.slug).success) problems.push("slug");
  if (
    !appPlatformsSchema.safeParse(data.platforms).success ||
    stableStringify(normalizePlatforms(data.platforms)) !== stableStringify(data.platforms)
  ) problems.push("platforms");
  const screenshots = data.screenshots;
  if (!Array.isArray(screenshots) || screenshots.length > 12 || normalizeScreenshots(screenshots).length !== screenshots.length) {
    problems.push("screenshots");
  }
  return problems;
}

function millis(value: unknown): number {
  return (value as { toMillis?: () => number } | undefined)?.toMillis?.() ?? NaN;
}

function reviewProblems(review: QueryDocumentSnapshot, app: QueryDocumentSnapshot | undefined, now: number): string[] {
  const data = review.data();
  const problems: string[] = [];
  if (!app) problems.push("app does not exist");
  if (!data.appId || !data.userId || review.id !== makeReviewId(String(data.appId), String(data.userId))) problems.push("unexpected ID");
  if (isReservedDisplayName(String(data.userDisplayName ?? ""))) problems.push("reserved display name");
  const created = millis(data.createdAt);
  const updated = millis(data.updatedAt);
  if (!(created <= updated && updated <= now) || (app && created < millis(app.get("createdAt")))) problems.push("implausible timestamps");
  return problems;
}

function ratingsFor(reviews: QueryDocumentSnapshot[]) {
  const { ratingAvg, ratingCount } = computeRatingSummaryFromRatings(reviews.map((doc) => Number(doc.get("rating"))));
  return { ratingAvg, ratingCount };
}

export async function inspectModerationData(db: Firestore): Promise<ModerationDataReport> {
  const [apps, reviews, reservations] = await Promise.all([
    db.collection(COLLECTIONS.APPS).get(),
    db.collection(COLLECTIONS.REVIEWS).get(),
    db.collection(COLLECTIONS.SLUGS).get(),
  ]);
  const appsById = new Map(apps.docs.map((doc) => [doc.id, doc]));
  const reserved = new Set(reservations.docs.map((doc) => doc.id));
  const report: ModerationDataReport = {
    invalidListings: [], duplicateSlugs: [], missingReservations: [],
    ratingMismatches: [], suspiciousReviews: [], recheckByHand: [],
  };

  const bySlug = new Map<string, QueryDocumentSnapshot[]>();
  for (const app of apps.docs) {
    const data = app.data();
    const problems = listingProblems(data);
    if (problems.length) report.invalidListings.push({ appId: app.id, problems });
    const slug = String(data.slug);
    bySlug.set(slug, [...(bySlug.get(slug) ?? []), app]);

    const actual = ratingsFor(reviews.docs.filter((doc) => doc.get("appId") === app.id));
    if (actual.ratingAvg !== data.ratingAvg || actual.ratingCount !== data.ratingCount) {
      report.ratingMismatches.push({ appId: app.id, stored: [data.ratingAvg, data.ratingCount], actual: [actual.ratingAvg, actual.ratingCount] });
    }
    if (data.status === "approved" && (data.featured || data.ownerVerifiedAt)) {
      report.recheckByHand.push({ appId: app.id, slug, featured: Boolean(data.featured), verified: Boolean(data.ownerVerifiedAt), changedAt: app.updateTime.toDate().toISOString() });
    }
  }

  for (const [slug, matches] of bySlug) {
    if (matches.length > 1) {
      report.duplicateSlugs.push({ slug, apps: matches.map((doc) => ({ appId: doc.id, status: String(doc.get("status")) })) });
    }
    const approved = matches.filter((doc) => doc.get("status") === "approved");
    // Duplicates need a human decision before either listing gets the slug.
    if (approved.length === 1 && appSlugSchema.safeParse(slug).success && !reserved.has(slug)) {
      report.missingReservations.push({ slug, appId: approved[0]!.id });
    }
  }

  const now = Date.now();
  for (const review of reviews.docs) {
    const problems = reviewProblems(review, appsById.get(String(review.get("appId"))), now);
    if (problems.length) report.suspiciousReviews.push({ reviewId: review.id, problems });
  }
  return report;
}

/**
 * Creates missing slug reservations and recomputes mismatched ratings. Never
 * deletes or edits listings or reviews; those findings are for a human.
 */
export async function repairModerationData(db: Firestore, report: ModerationDataReport) {
  for (const { slug, appId } of report.missingReservations) {
    await db.collection(COLLECTIONS.SLUGS).doc(slug).create({ appId });
  }
  for (const { appId } of report.ratingMismatches) {
    await db.runTransaction(async (tx) => {
      const appRef = db.collection(COLLECTIONS.APPS).doc(appId);
      const app = await tx.get(appRef);
      const stored = await tx.get(db.collection(COLLECTIONS.REVIEWS).where("appId", "==", appId));
      if (app.exists) tx.update(appRef, ratingsFor(stored.docs));
    });
  }
}
