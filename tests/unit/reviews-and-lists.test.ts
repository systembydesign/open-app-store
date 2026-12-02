import { describe, expect, it } from "vitest";
import {
  buildUserProfilePayload,
  formatAuthError,
  getUserInitials,
  resolveUserDisplayName,
  sanitizePhotoUrl,
} from "@/lib/auth/profile";
import {
  addAppToListIds,
  countListsContainingApp,
  MAX_FAVORITE_LIST_APPS,
  normalizeListName,
  removeAppFromListIds,
  toggleAppInListIds,
  validateFavoriteListName,
} from "@/lib/lists/helpers";
import {
  computeRatingAfterCreate,
  computeRatingAfterDelete,
  computeRatingAfterUpdate,
  computeRatingDistribution,
  computeRatingSummaryFromRatings,
  makeReviewId,
  reviewSubmissionPayloadSchema,
  roundRatingAvg,
} from "@/lib/reviews/rating";

describe("Rating aggregation math", () => {
  it("computes average and count accurately on create", () => {
    expect(computeRatingAfterCreate(0, 0, 5)).toEqual({
      ratingAvg: 5,
      ratingCount: 1,
    });
    expect(computeRatingAfterCreate(5, 1, 4)).toEqual({
      ratingAvg: 4.5,
      ratingCount: 2,
    });
    // Rounding to 2 decimal places: (5 + 4 + 4) / 3 = 4.3333 -> 4.33
    expect(computeRatingAfterCreate(4.5, 2, 4)).toEqual({
      ratingAvg: 4.33,
      ratingCount: 3,
    });
  });

  it("computes average and preserves count on update", () => {
    expect(computeRatingAfterUpdate(4.5, 2, 4, 5)).toEqual({
      ratingAvg: 5,
      ratingCount: 2,
    });
    expect(computeRatingAfterUpdate(4, 3, 5, 2)).toEqual({
      ratingAvg: 3,
      ratingCount: 3,
    });
    // Single review updated from 5 to 2
    expect(computeRatingAfterUpdate(5, 1, 5, 2)).toEqual({
      ratingAvg: 2,
      ratingCount: 1,
    });
  });

  it("computes average and handles zero-reviews edge case on delete", () => {
    expect(computeRatingAfterDelete(5, 1, 5)).toEqual({
      ratingAvg: 0,
      ratingCount: 0,
    });
    expect(computeRatingAfterDelete(0, 0, 5)).toEqual({
      ratingAvg: 0,
      ratingCount: 0,
    });
    expect(computeRatingAfterDelete(4.5, 2, 4)).toEqual({
      ratingAvg: 5,
      ratingCount: 1,
    });
    // (5 + 4 + 3) / 3 = 4 -> remove 3 -> (5 + 4) / 2 = 4.5
    expect(computeRatingAfterDelete(4, 3, 3)).toEqual({
      ratingAvg: 4.5,
      ratingCount: 2,
    });
  });

  it("clamps and rounds rating averages safely", () => {
    expect(roundRatingAvg(-1)).toBe(0);
    expect(roundRatingAvg(Number.NaN)).toBe(0);
    expect(roundRatingAvg(6.2)).toBe(5);
    expect(roundRatingAvg(4.6666)).toBe(4.67);
  });

  it("computes star distribution and summary from ratings list", () => {
    expect(computeRatingSummaryFromRatings([])).toEqual({
      ratingAvg: 0,
      ratingCount: 0,
      distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
    });

    expect(computeRatingDistribution([5, 5, 4, 2, 5, 1])).toEqual({
      1: 1,
      2: 1,
      3: 0,
      4: 1,
      5: 3,
    });

    expect(computeRatingSummaryFromRatings([5, 4, 5, 2])).toEqual({
      ratingAvg: 4,
      ratingCount: 4,
      distribution: { 1: 0, 2: 1, 3: 0, 4: 1, 5: 2 },
    });
  });
});

describe("Review ID and payload validation", () => {
  it("creates deterministic composite review IDs", () => {
    expect(makeReviewId("atelier-notes", "user-123")).toBe(
      "atelier-notes_user-123",
    );
    expect(() => makeReviewId("", "user-123")).toThrow();
    expect(() => makeReviewId("atelier-notes", "   ")).toThrow();
  });

  it("validates review submission payloads via Zod", () => {
    expect(
      reviewSubmissionPayloadSchema.safeParse({
        rating: 5,
        body: "Minimalist and fast.",
      }).success,
    ).toBe(true);

    // Optional empty body defaults cleanly
    const ratingOnly = reviewSubmissionPayloadSchema.safeParse({ rating: 4 });
    expect(ratingOnly.success).toBe(true);
    if (ratingOnly.success) {
      expect(ratingOnly.data.body).toBe("");
    }

    // Rejects invalid ratings and overly long body
    expect(reviewSubmissionPayloadSchema.safeParse({ rating: 0 }).success).toBe(
      false,
    );
    expect(reviewSubmissionPayloadSchema.safeParse({ rating: 6 }).success).toBe(
      false,
    );
    expect(
      reviewSubmissionPayloadSchema.safeParse({ rating: 3.5 }).success,
    ).toBe(false);
    expect(
      reviewSubmissionPayloadSchema.safeParse({
        rating: 5,
        body: "a".repeat(2001),
      }).success,
    ).toBe(false);
  });
});

describe("Favorite list helpers", () => {
  it("normalizes and validates list names", () => {
    expect(normalizeListName("  Daily   Tools  ")).toBe("Daily Tools");
    expect(validateFavoriteListName("  Favorites ")).toEqual({
      valid: true,
      value: "Favorites",
    });
    expect(validateFavoriteListName("   ").valid).toBe(false);
    expect(validateFavoriteListName("a".repeat(81)).valid).toBe(false);
  });

  it("adds, removes, deduplicates, and toggles apps in list IDs", () => {
    expect(addAppToListIds(["a"], "b")).toEqual(["a", "b"]);
    expect(addAppToListIds(["a", "b"], "a")).toEqual(["a", "b"]);
    expect(removeAppFromListIds(["a", "b"], "a")).toEqual(["b"]);
    expect(toggleAppInListIds(["a"], "b")).toEqual(["a", "b"]);
    expect(toggleAppInListIds(["a", "b"], "a")).toEqual(["b"]);
  });

  it("enforces the 200-app limit per favorite list", () => {
    const full = Array.from(
      { length: MAX_FAVORITE_LIST_APPS },
      (_, i) => `app-${i}`,
    );
    expect(() => addAppToListIds(full, "app-overflow")).toThrow();
  });

  it("counts how many lists contain a given app", () => {
    const lists = [
      { appIds: ["a", "b"] },
      { appIds: ["c"] },
      { appIds: ["a", "d"] },
    ];
    expect(countListsContainingApp(lists, "a")).toBe(2);
    expect(countListsContainingApp(lists, "z")).toBe(0);
  });
});

describe("Auth profile helpers", () => {
  it("resolves display names with sensible fallbacks", () => {
    expect(
      resolveUserDisplayName({ displayName: "Ada Lovelace" }),
    ).toBe("Ada Lovelace");
    expect(
      resolveUserDisplayName({ displayName: null, email: "ada@example.com" }),
    ).toBe("ada");
    expect(resolveUserDisplayName({ displayName: "   ", email: null })).toBe(
      "Member",
    );
    expect(
      resolveUserDisplayName({ displayName: "Old" }, "Explicit Name"),
    ).toBe("Explicit Name");
  });

  it("sanitizes photoURLs and builds valid user profile payloads", () => {
    expect(sanitizePhotoUrl("https://example.com/a.png")).toBe(
      "https://example.com/a.png",
    );
    expect(sanitizePhotoUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizePhotoUrl("")).toBeNull();
    expect(
      buildUserProfilePayload({
        displayName: "Grace Hopper",
        photoURL: "https://example.com/grace.png",
      }),
    ).toEqual({
      displayName: "Grace Hopper",
      photoURL: "https://example.com/grace.png",
    });
  });

  it("extracts initials and formats auth errors cleanly", () => {
    expect(getUserInitials("Ada Lovelace")).toBe("AL");
    expect(getUserInitials("Ada")).toBe("AD");
    expect(getUserInitials("")).toBe("M");
    expect(formatAuthError({ code: "auth/email-already-in-use" })).toContain(
      "already exists",
    );
  });
});
