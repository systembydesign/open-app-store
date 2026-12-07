import { beforeEach, describe, expect, it, vi } from "vitest";
import { getAdminDb } from "@/lib/firebase/admin";
import { getApprovedAppBySlug, getPublicCatalog } from "@/lib/apps/queries";
import { toPublicReview } from "@/lib/reviews/public";

vi.mock("@/lib/firebase/admin", () => ({
  getAdminDb: vi.fn(),
  isAdminUsingEmulators: () => true,
}));

const stored = {
  slug: "app", name: "App", status: "approved", ownerId: "secret-owner",
  moderationNote: "secret-note", importedFrom: "secret-source",
  ownerVerifiedAt: "2026-12-01T00:00:00.000Z", ownerVerificationMethod: "manual",
  ownerVerifiedBy: "secret-admin", ownerVerificationReason: "secret-reason",
  internalFutureField: "secret-future",
  fdroid: {
    packageId: "org.example.app", sourceUrl: "https://f-droid.org/en/packages/org.example.app/",
    developer: null, categories: [], metadataUrl: "https://f-droid.org/repo/index-v2.json",
    batchId: "secret-batch",
  },
  wikidata: {
    qid: "Q12345", sourceUrl: "https://www.wikidata.org/wiki/Q12345",
    developer: "Wikidata Dev", mode: "imported", addedPlatforms: ["ios"],
    batchId: "secret-wikidata-batch",
  },
};

describe("public data", () => {
  beforeEach(() => {
    const docs = [{ id: "app", data: () => stored }];
    const query = { where: () => query, get: async () => ({ docs }) };
    vi.mocked(getAdminDb).mockReturnValue({
      collection: (name: string) =>
        name === "slugs" ? { doc: () => ({ get: async () => ({ exists: false }) }) } : query,
    } as unknown as ReturnType<typeof getAdminDb>);
  });

  it("sends neither moderation, ownership nor audit fields to pages", async () => {
    const [listed] = (await getPublicCatalog()).apps;
    const detail = await getApprovedAppBySlug("app");
    for (const app of [listed, detail]) {
      expect(app).toMatchObject({ name: "App", ownerVerificationMethod: "manual" });
      expect(JSON.stringify(app)).not.toContain("secret-");
      expect(app).not.toHaveProperty("ownerId");
      expect(app).not.toHaveProperty("moderationNote");
    }
  });

  it("removes account IDs from reviews, including the one inside the review ID", () => {
    const review = toPublicReview({
      id: "app_secret-uid", appId: "app", userId: "secret-uid", userDisplayName: "ada@example.com",
      rating: 4, body: "Good", createdAt: stored.ownerVerifiedAt, updatedAt: stored.ownerVerifiedAt,
    });
    expect(JSON.stringify(review)).not.toContain("secret-uid");
    expect(review.userDisplayName).toBe("Member");
  });
});
