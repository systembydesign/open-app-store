import { readFileSync } from "node:fs";
import path from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { deleteDoc, doc, getDoc, setDoc, Timestamp, updateDoc, writeBatch, type Firestore } from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { applyDeveloperUpdate } from "@/lib/developer/service";

let testEnv: RulesTestEnvironment;

const content = {
  slug: "focus-notes",
  name: "Focus Notes",
  tagline: "Calm notes",
  description: "A calm note-taking app.",
  iconUrl: "https://example.com/icon.png",
  screenshots: [] as string[],
  platforms: { web: { url: "https://focus.example.com" } },
  websiteUrl: null,
  category: "productivity" as const,
  pricing: "free" as const,
  languages: [] as string[],
  isOpenSource: false,
  repoUrl: null,
  license: null,
  themeColor: null,
};

function appDoc(overrides: Record<string, unknown> = {}) {
  return {
    ...content,
    status: "pending",
    moderationNote: null,
    featured: false,
    ownerId: "dev-1",
    ratingAvg: 0,
    ratingCount: 0,
    importedFrom: null,
    createdAt: Timestamp.now(),
    updatedAt: Timestamp.now(),
    ...overrides,
  };
}

const verified = {
  ownerVerifiedAt: Timestamp.now(),
  ownerVerifiedDomain: "focus.example.com",
  ownerVerificationMethod: "dns",
};

async function seed(id: string, data: Record<string, unknown>, collection = "apps") {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), collection, id), data);
  });
}

const owner = () => testEnv.authenticatedContext("dev-1").firestore();
const edit = (data: Record<string, unknown>, id = "app") =>
  updateDoc(doc(owner(), "apps", id), { ...data, updatedAt: Timestamp.now() });

describe("listing integrity rules", () => {
  beforeAll(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: "demo-open-app-store",
      firestore: {
        rules: readFileSync(path.resolve(process.cwd(), "firebase/firestore.rules"), "utf8"),
        host: "127.0.0.1",
        port: 8080,
      },
    });
  });
  beforeEach(() => testEnv.clearFirestore());
  afterAll(() => testEnv.cleanup());

  it("returns a changed approved listing to review", async () => {
    await seed("app", appDoc({ status: "approved", featured: true }));
    await assertFails(edit({ name: "Swapped" }));
    await assertFails(edit({ iconUrl: "https://other.example.com/i.png", status: "pending" }));
    await assertFails(edit({ status: "approved", featured: false, description: "Swapped" }));
    await assertSucceeds(edit({}));
    await assertSucceeds(edit({ name: "Swapped", status: "pending", featured: false }));
    await assertFails(edit({ status: "approved" }));
    await assertFails(edit({ featured: true }));
  });

  it("requires verification to be dropped when the name or a link changes", async () => {
    await seed("app", appDoc({ status: "approved", ...verified }));
    const review = { status: "pending", featured: false };
    const cleared = { ownerVerifiedAt: null, ownerVerifiedDomain: null, ownerVerificationMethod: null };
    for (const change of [
      { name: "Other" },
      { websiteUrl: "https://other.example.com" },
      { platforms: { web: { url: "https://other.example.com" } } },
    ]) {
      await assertFails(edit({ ...change, ...review }));
    }
    await assertFails(edit({ ownerVerifiedDomain: "other.example.com" }));
    await assertSucceeds(edit({ tagline: "Still verified", ...review }));
    await assertSucceeds(edit({ name: "Other", ...cleared }));
    await assertFails(edit(verified));
  });

  it("applies the same transitions through the developer portal update", async () => {
    await seed("app", appDoc({ status: "approved", featured: true, ...verified }));
    const db = owner() as unknown as Firestore;
    const input = { ...content, importedFrom: null };
    await expect(applyDeveloperUpdate(db, "app", input)).resolves.toEqual({ returnedToReview: false, verificationCleared: false });
    expect((await getDoc(doc(db, "apps", "app"))).data()).toMatchObject({ status: "approved", featured: true });
    await expect(applyDeveloperUpdate(db, "app", { ...input, name: "Renamed" })).resolves.toEqual({ returnedToReview: true, verificationCleared: true });
    expect((await getDoc(doc(db, "apps", "app"))).data()).toMatchObject({ status: "pending", featured: false, ownerVerifiedAt: null });
  });

  it("validates every platform entry and screenshot", async () => {
    const db = owner();
    const create = (id: string, overrides: Record<string, unknown>) => setDoc(doc(db, "apps", id), appDoc(overrides));
    const url = "https://example.com/a";
    const link = { url, label: "Get it", minVersion: "1.0" };
    // The largest legal document must stay within the rules evaluation limits.
    const full = {
      platforms: {
        pwa: { ...link, manifestUrl: url, offlineCapable: true, installNotes: "Add it" },
        ios: link, android: link, macos: link, windows: link, linux: link, web: link,
      },
      screenshots: Array.from({ length: 12 }, () => url),
      languages: ["en-US", "sv-SE"],
    };
    await assertSucceeds(create("full", full));
    await assertSucceeds(updateDoc(doc(db, "apps", "full"), { name: "Edited", updatedAt: Timestamp.now() }));
    await seed("verified", appDoc({ ...full, status: "approved", ...verified, ownerVerifiedBy: "admin", ownerVerificationReason: "Checked" }));
    const other = "https://example.com/b";
    await assertSucceeds(edit({
      name: "New", tagline: "New", description: "New", iconUrl: other, websiteUrl: other, repoUrl: other,
      category: "design", pricing: "paid", languages: ["sv-SE"], license: "GPL", themeColor: "#222222",
      screenshots: full.screenshots.map(() => other),
      platforms: Object.fromEntries(Object.entries(full.platforms).map(([key, value]) => [key, { ...value, url: other }])),
      status: "pending", featured: false, ownerVerifiedAt: null, ownerVerifiedDomain: null,
      ownerVerificationMethod: null, ownerVerifiedBy: null, ownerVerificationReason: null,
    }, "verified"));
    const invalid: Record<string, unknown>[] = [
      { platforms: { web: {} } },
      { platforms: { web: url } },
      { platforms: { web: { url: 1 } } },
      { platforms: { web: { url: "intent://example" } } },
      { platforms: { web: { url, label: { nested: 1 } } } },
      { platforms: { web: { url, extra: true } } },
      { platforms: { web: { url, label: 1 } } },
      { platforms: { web: { url, label: ["a"] } } },
      { platforms: { web: { url, minVersion: true } } },
      { platforms: { web: { url, label: "a\nb" } } },
      { platforms: { web: { url: `${url} ${url}` } } },
      { platforms: { web: { url, label: "a".repeat(61) } } },
      { platforms: { ios: { url, manifestUrl: url } } },
      { platforms: { pwa: { url, offlineCapable: "yes" } } },
      { platforms: { ...full.platforms, web: {} } },
      { screenshots: [1] },
      { screenshots: [...full.screenshots.slice(1), "data:text/html,x"] },
      { screenshots: [...full.screenshots, url] },
    ];
    for (const [index, overrides] of invalid.entries()) {
      await assertFails(create(`bad-${index}`, overrides));
      await assertFails(updateDoc(doc(db, "apps", "full"), { ...overrides, updatedAt: Timestamp.now() }));
    }
  });

  it("freezes a published slug and keeps reservations server-only", async () => {
    await seed("app", appDoc({ status: "approved" }));
    await assertFails(edit({ slug: "popular-app", status: "pending", featured: false }));
    await seed("draft", appDoc());
    await assertSucceeds(edit({ slug: "draft-renamed" }, "draft"));
    await seed("draft-renamed", { appId: "draft" }, "slugs");
    await assertFails(edit({ slug: "popular-app" }, "draft"));
    await assertSucceeds(edit({ tagline: "Same slug" }, "draft"));
    await assertFails(setDoc(doc(owner(), "slugs", "popular-app"), { appId: "draft" }));
    await assertFails(deleteDoc(doc(owner(), "slugs", "draft-renamed")));
  });

  it("denies every direct client write to reviews", async () => {
    await seed("app", appDoc({ status: "approved" }));
    const review = { appId: "app", userId: "dev-2", userDisplayName: "Ada", rating: 5, body: "", createdAt: Timestamp.now(), updatedAt: Timestamp.now() };
    const db = testEnv.authenticatedContext("dev-2").firestore();
    await assertFails(setDoc(doc(db, "reviews", "app_dev-2"), review));
    await seed("app_dev-2", review, "reviews");
    await assertFails(updateDoc(doc(db, "reviews", "app_dev-2"), { rating: 1 }));
    await assertFails(deleteDoc(doc(db, "reviews", "app_dev-2")));
    const admin = testEnv.authenticatedContext("admin", { admin: true }).firestore();
    const batch = writeBatch(admin);
    batch.delete(doc(admin, "reviews", "app_dev-2"));
    await assertFails(batch.commit());
  });
});
