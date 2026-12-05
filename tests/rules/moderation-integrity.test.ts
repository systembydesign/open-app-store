import { randomUUID } from "node:crypto";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getAdminDb: vi.fn(), user: vi.fn() }));
vi.mock("@/lib/firebase/admin", () => ({ getAdminDb: mocks.getAdminDb, isAdminUsingEmulators: () => true }));
vi.mock("@/lib/firebase/request-auth", () => ({
  verifyRequestUser: mocks.user,
  isDecodedAdmin: (user: { admin?: boolean } | null) => user?.admin === true,
}));
vi.mock("@/lib/pwa-parser", () => ({ checkPwaApp: async () => ({ passed: true, checks: [] }) }));

import { POST as moderate } from "@/app/api/admin/apps/[appId]/moderate/route";
import { DELETE as removeReview, GET as listReviews, POST as postReview } from "@/app/api/apps/[appId]/reviews/route";
import { getApprovedAppBySlug } from "@/lib/apps/queries";
import { appRevision } from "@/lib/apps/revision";
import { inspectModerationData, repairModerationData } from "@/lib/moderation/data-check";
import { REVIEW_WRITE_LIMIT } from "@/lib/rate-limit";

// A separate project keeps these commits apart from the rules test fixtures.
describe("moderation and review integrity", () => {
  const projectId = "demo-open-app-store-integrity";
  const app = initializeApp({ projectId }, `integrity-${randomUUID()}`);
  const db = getFirestore(app);

  beforeAll(() => {
    if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Firestore emulator required");
    mocks.getAdminDb.mockReturnValue(db);
  });
  beforeEach(async () => {
    for (const name of ["apps", "reviews", "slugs", "reviewWriteRateLimits"]) await db.recursiveDelete(db.collection(name));
    mocks.user.mockResolvedValue({ uid: "admin", admin: true });
  });
  afterAll(async () => {
    await db.terminate();
    await deleteApp(app);
  });

  async function seed(id: string, overrides: Record<string, unknown> = {}) {
    const data = {
      slug: "popular-app", name: "Popular", ownerId: id, status: "pending", featured: false,
      platforms: { web: { url: "https://example.com" } }, screenshots: [],
      ratingAvg: 0, ratingCount: 0, createdAt: Timestamp.now(), updatedAt: Timestamp.now(), ...overrides,
    };
    await db.collection("apps").doc(id).set(data);
    return appRevision(data);
  }
  const context = (appId: string) => ({ params: Promise.resolve({ appId }) });
  const send = (appId: string, revision: string, status = "approved") =>
    moderate(new NextRequest("http://localhost/moderate", { method: "POST", body: JSON.stringify({ status, revision }) }), context(appId));
  const stored = async (path: string) => (await db.doc(path).get()).data();

  it("rejects approval of content the admin did not review", async () => {
    const revision = await seed("app");
    await db.doc("apps/app").update({ name: "Swapped after review" });
    expect((await send("app", revision)).status).toBe(409);
    expect(await stored("apps/app")).toMatchObject({ status: "pending" });
  });

  it("ignores rating changes and returns the next revision", async () => {
    const revision = await seed("app");
    await db.doc("apps/app").update({ ratingCount: 3, updatedAt: Timestamp.now() });
    const response = await send("app", revision);
    expect(response.status).toBe(200);
    expect((await send("app", (await response.json()).app.revision, "rejected")).status).toBe(200);
  });

  it("refuses to publish invalid platform data", async () => {
    const revision = await seed("app", { platforms: { web: {} } });
    expect((await send("app", revision)).status).toBe(422);
  });

  it("keeps a slug with its first publisher, even while it is back in review", async () => {
    expect((await send("zzz-original", await seed("zzz-original"))).status).toBe(200);
    expect(await stored("slugs/popular-app")).toEqual({ appId: "zzz-original" });
    const copy = await seed("000-copy");
    expect((await send("000-copy", copy)).status).toBe(409);
    await db.doc("apps/zzz-original").update({ status: "pending" });
    expect((await send("000-copy", copy)).status).toBe(409);
    await db.doc("apps/zzz-original").delete();
    expect((await send("000-copy", copy)).status).toBe(200);
  });

  it("resolves an existing duplicate slug to the reservation holder", async () => {
    await seed("000-copy", { status: "approved", name: "Copy" });
    await seed("zzz-original", { status: "approved", name: "Original" });
    await db.doc("slugs/popular-app").set({ appId: "zzz-original" });
    expect((await getApprovedAppBySlug("popular-app"))?.name).toBe("Original");
  });

  const review = (appId: string, body: unknown) =>
    postReview(new NextRequest("http://localhost/reviews", { method: "POST", body: JSON.stringify(body) }), context(appId));
  const remove = (appId: string, query = "") =>
    removeReview(new NextRequest(`http://localhost/reviews${query}`, { method: "DELETE" }), context(appId));

  it("derives ratings from stored reviews and names from the token", async () => {
    await seed("app", { status: "approved", ratingAvg: 5, ratingCount: 40 });
    mocks.user.mockResolvedValue({ uid: "u1", name: "Open App Store Admin", email: "private@example.com" });
    const response = await review("app", { rating: 2, userDisplayName: "Chosen" });
    expect((await response.json()).review.userDisplayName).toBe("Member");
    expect(await stored("apps/app")).toMatchObject({ ratingAvg: 2, ratingCount: 1 });
    await review("app", { rating: 4 });
    expect(await stored("apps/app")).toMatchObject({ ratingAvg: 4, ratingCount: 1 });
    await remove("app");
    expect(await stored("apps/app")).toMatchObject({ ratingAvg: 0, ratingCount: 0 });
  });

  it("lets only admins remove another member's review", async () => {
    await seed("app", { status: "approved" });
    mocks.user.mockResolvedValue({ uid: "u1" });
    await review("app", { rating: 5 });
    mocks.user.mockResolvedValue({ uid: "u2" });
    expect((await remove("app", "?userId=u1")).status).toBe(403);
    mocks.user.mockResolvedValue({ uid: "admin", admin: true });
    expect((await remove("app", "?userId=u1")).status).toBe(200);
    expect(await stored("apps/app")).toMatchObject({ ratingCount: 0 });
  });

  it("serves reviews without account IDs and returns the caller their own", async () => {
    await seed("app", { status: "approved" });
    mocks.user.mockResolvedValue({ uid: "private-uid" });
    const saved = (await (await review("app", { rating: 5 })).json()).review;
    const list = async () => (await listReviews(new NextRequest("http://localhost/reviews"), context("app"))).json();

    expect(await list()).toMatchObject({ ownReview: { id: saved.id, rating: 5 } });
    mocks.user.mockResolvedValue(null);
    const anonymous = await list();
    expect(anonymous.ownReview).toBeNull();
    expect(anonymous.reviews).toHaveLength(1);
    expect(JSON.stringify({ saved, anonymous })).not.toContain("private-uid");
    mocks.user.mockResolvedValue({ uid: "admin", admin: true });
    expect((await list()).reviews[0].userId).toBe("private-uid");
  });

  it("limits how often a member can change reviews, but not admin removal", async () => {
    await seed("app", { status: "approved" });
    mocks.user.mockResolvedValue({ uid: "busy" });
    for (let i = 0; i < REVIEW_WRITE_LIMIT.max; i += 1) {
      expect((await review("app", { rating: 5 })).status).toBe(200);
    }
    const limited = await review("app", { rating: 1 });
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect((await remove("app")).status).toBe(429);
    mocks.user.mockResolvedValue({ uid: "admin", admin: true });
    expect((await remove("app", "?userId=busy")).status).toBe(200);
  });

  it("reports existing data without writing, then repairs only derived data", async () => {
    await seed("app", { status: "approved", ratingAvg: 5, ratingCount: 9 });
    await seed("broken", { slug: "broken", platforms: { web: {} } });
    await db.doc("reviews/ghost_u1").set({ appId: "ghost", userId: "u1", userDisplayName: "Admin", rating: 5, createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    const report = await inspectModerationData(db);
    expect(report.invalidListings).toEqual([{ appId: "broken", problems: ["platforms"] }]);
    expect(report.missingReservations).toEqual([{ slug: "popular-app", appId: "app" }]);
    expect(report.ratingMismatches.map((item) => item.appId)).toEqual(["app"]);
    expect(report.suspiciousReviews[0]?.problems).toEqual(["app does not exist", "reserved display name"]);
    expect(await stored("slugs/popular-app")).toBeUndefined();
    await repairModerationData(db, report);
    expect(await stored("slugs/popular-app")).toEqual({ appId: "app" });
    expect(await stored("apps/app")).toMatchObject({ ratingAvg: 0, ratingCount: 0 });
    expect(await stored("reviews/ghost_u1")).toBeDefined();
  });
});
