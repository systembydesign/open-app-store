import { readFileSync } from "node:fs";
import path from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";

const PROJECT_ID = "demo-open-app-store";

let testEnv: RulesTestEnvironment;

function makeAppDoc(overrides: Record<string, unknown> = {}) {
  const now = Timestamp.now();
  return {
    slug: "atelier-notes",
    name: "Atelier Notes",
    tagline: "Offline-first markdown notebook",
    description: "A refined editorial notebook available as a PWA and desktop app.",
    iconUrl: "https://example.com/icon.png",
    screenshots: ["https://example.com/screen-1.png"],
    platforms: {
      pwa: { url: "https://atelier.example.com" },
    },
    category: "writing",
    pricing: "free",
    isOpenSource: true,
    repoUrl: "https://github.com/example/atelier",
    license: "MIT",
    themeColor: "#141413",
    status: "pending",
    moderationNote: null,
    featured: false,
    ownerId: "dev-1",
    ratingAvg: 0,
    ratingCount: 0,
    importedFrom: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeUserDoc(overrides: Record<string, unknown> = {}) {
  const now = Timestamp.now();
  return {
    displayName: "Ada Lovelace",
    photoURL: "https://example.com/ada.png",
    role: "user",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeFavoriteListDoc(overrides: Record<string, unknown> = {}) {
  const now = Timestamp.now();
  return {
    ownerId: "user-1",
    name: "Daily Tools",
    appIds: ["app-approved"],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeReviewDoc(overrides: Record<string, unknown> = {}) {
  const now = Timestamp.now();
  return {
    appId: "app-approved",
    userId: "user-1",
    userDisplayName: "Ada",
    rating: 5,
    body: "Clean typography and fast offline support.",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe("Firestore Security Rules", () => {
  beforeAll(async () => {
    const rules = readFileSync(
      path.resolve(process.cwd(), "firebase/firestore.rules"),
      "utf8",
    );
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules,
        host: "127.0.0.1",
        port: 8080,
      },
    });
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
  });

  afterAll(async () => {
    await testEnv.cleanup();
  });

  describe("apps collection", () => {
    it("keeps F-Droid attribution server controlled while allowing a claimed owner to edit", async () => {
      const ownerDb = testEnv.authenticatedContext("dev-1").firestore();
      const fdroid = { packageId: "org.example.app", sourceUrl: "https://f-droid.org/packages/org.example.app/", developer: "Source Author", categories: ["Writing"], metadataUrl: "https://gitlab.com/fdroid/fdroiddata/-/blob/master/metadata/org.example.app.yml", batchId: "fdroid-pilot-50-v1" };
      await assertFails(setDoc(doc(ownerDb, "apps", "forged-source"), makeAppDoc({ fdroid })));
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "apps", "fdroid-claimed"), makeAppDoc({ status: "approved", importedFrom: "fdroid-pilot-50-v1", fdroid, ownerVerifiedAt: Timestamp.now(), ownerVerifiedDomain: "example.org" }));
      });
      const correction = { tagline: "Owner correction", status: "pending", updatedAt: Timestamp.now() };
      await assertSucceeds(updateDoc(doc(ownerDb, "apps", "fdroid-claimed"), correction));
      await assertFails(updateDoc(doc(ownerDb, "apps", "fdroid-claimed"), { "fdroid.developer": "Forged Author" }));
    });

    it("keeps Wikidata attribution server controlled while allowing a claimed owner to edit", async () => {
      const ownerDb = testEnv.authenticatedContext("dev-1").firestore();
      const wikidata = {
        qid: "Q12345",
        sourceUrl: "https://www.wikidata.org/wiki/Q12345",
        developer: "Wikidata Author",
        mode: "imported",
        addedPlatforms: ["ios", "android"],
        batchId: "wikidata-2026-12-07",
      };
      await assertFails(setDoc(doc(ownerDb, "apps", "forged-wikidata"), makeAppDoc({ wikidata })));
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(
          doc(ctx.firestore(), "apps", "wikidata-claimed"),
          makeAppDoc({
            status: "approved",
            importedFrom: "wikidata",
            wikidata,
            ownerVerifiedAt: Timestamp.now(),
            ownerVerifiedDomain: "example.org",
          }),
        );
      });
      const correction = { tagline: "Owner correction", status: "pending", featured: false, updatedAt: Timestamp.now() };
      await assertSucceeds(updateDoc(doc(ownerDb, "apps", "wikidata-claimed"), correction));
      await assertFails(updateDoc(doc(ownerDb, "apps", "wikidata-claimed"), { "wikidata.developer": "Forged Author" }));
      await assertFails(
        updateDoc(doc(ownerDb, "apps", "wikidata-claimed"), {
          wikidata: { ...wikidata, qid: "Q99999", sourceUrl: "https://www.wikidata.org/wiki/Q99999" },
          updatedAt: Timestamp.now(),
        }),
      );
    });
    beforeEach(async () => {
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        await setDoc(
          doc(db, "apps", "app-approved"),
          makeAppDoc({ status: "approved", slug: "approved-app" }),
        );
        await setDoc(
          doc(db, "apps", "app-pending"),
          makeAppDoc({ status: "pending", slug: "pending-app" }),
        );
        await setDoc(
          doc(db, "apps", "app-rejected"),
          makeAppDoc({
            status: "rejected",
            slug: "rejected-app",
            moderationNote: "Broken install link",
          }),
        );
      });
    });

    it("denies public reads of app documents containing internal provenance", async () => {
      const anonDb = testEnv.unauthenticatedContext().firestore();

      await assertFails(getDoc(doc(anonDb, "apps", "app-approved")));
      await assertFails(getDoc(doc(anonDb, "apps", "app-pending")));
      await assertFails(getDoc(doc(anonDb, "apps", "app-rejected")));

      // Public listings are served by the server's provenance-sanitized catalog.
      await assertFails(
        getDocs(query(collection(anonDb, "apps"), where("status", "==", "approved"))),
      );
      await assertFails(getDocs(collection(anonDb, "apps")));
    });

    it("allows owners and admins to read non-approved apps", async () => {
      const ownerDb = testEnv.authenticatedContext("dev-1").firestore();
      const otherDb = testEnv.authenticatedContext("dev-2").firestore();
      const adminDb = testEnv
        .authenticatedContext("admin-1", { admin: true })
        .firestore();

      await assertSucceeds(getDoc(doc(ownerDb, "apps", "app-pending")));
      await assertFails(getDoc(doc(otherDb, "apps", "app-pending")));
      await assertSucceeds(getDoc(doc(adminDb, "apps", "app-pending")));
      await assertSucceeds(getDoc(doc(adminDb, "apps", "app-rejected")));
    });

    it("allows authenticated developers to create pending apps owned by themselves", async () => {
      const devDb = testEnv.authenticatedContext("dev-2").firestore();

      await assertSucceeds(
        setDoc(
          doc(devDb, "apps", "new-app"),
          makeAppDoc({ ownerId: "dev-2", status: "pending", featured: false }),
        ),
      );
    });

    it("allows optional language lists on new and existing apps", async () => {
      const db = testEnv.authenticatedContext("dev-2").firestore();
      const ref = doc(db, "apps", "language-test");
      await assertSucceeds(setDoc(ref, makeAppDoc({ ownerId: "dev-2" })));
      await assertSucceeds(updateDoc(ref, { languages: [] }));
      await assertSucceeds(updateDoc(ref, { languages: ["en-US", "sv-SE"] }));
      await assertFails(updateDoc(ref, { languages: "en-US" }));
      await assertFails(updateDoc(ref, { languages: Array(101).fill("en-US") }));
      await assertSucceeds(updateDoc(ref, { languages: Array(100).fill("en-US") }));
      await assertSucceeds(setDoc(doc(db, "apps", "language-create"), makeAppDoc({ ownerId: "dev-2", languages: Array(100).fill("en-US") })));
      for (const invalid of [null, 42, true, {}, { nested: ["en-US"] }, "english", "EN-US", "en-us", "e", "", "en-US|sv-SE", "en-US#sv-SE"]) {
        await assertFails(updateDoc(ref, { languages: [invalid] }));
        await assertFails(updateDoc(ref, { languages: ["en-US", invalid] }));
        await assertFails(updateDoc(ref, { languages: [...Array(99).fill("en-US"), invalid] }));
      }
      // Rules validate shape; locale membership and uniqueness are enforced by the app schema.
      await assertSucceeds(updateDoc(ref, { languages: ["zz-ZZ", "en-US", "en-US"] }));
    });

    it.each(["unknown", "free", "freemium", "paid"])("accepts explicit %s pricing", async (pricing) => {
      const db = testEnv.authenticatedContext("dev-2").firestore();
      await assertSucceeds(setDoc(doc(db, "apps", "pricing-test"), makeAppDoc({ ownerId: "dev-2", pricing })));
      await assertSucceeds(updateDoc(doc(db, "apps", "pricing-test"), { pricing: "unknown" }));
    });

    it.each([null, "barter"])("rejects invalid pricing %j", async (pricing) => {
      const db = testEnv.authenticatedContext("dev-2").firestore();
      await assertFails(setDoc(doc(db, "apps", "pricing-test"), makeAppDoc({ ownerId: "dev-2", pricing })));
    });

    it("blocks developers from self-approving, featuring, or spoofing ownerId on create", async () => {
      const devDb = testEnv.authenticatedContext("dev-2").firestore();

      await assertFails(
        setDoc(
          doc(devDb, "apps", "bad-approved"),
          makeAppDoc({ ownerId: "dev-2", status: "approved" }),
        ),
      );
      await assertFails(
        setDoc(
          doc(devDb, "apps", "bad-featured"),
          makeAppDoc({ ownerId: "dev-2", featured: true }),
        ),
      );
      await assertFails(
        setDoc(
          doc(devDb, "apps", "bad-owner"),
          makeAppDoc({ ownerId: "dev-1", status: "pending" }),
        ),
      );
      await assertFails(
        setDoc(
          doc(devDb, "apps", "spoofed-claim"),
          makeAppDoc({ ownerVerifiedAt: Timestamp.now(), ownerVerifiedDomain: "attacker.example" }),
        ),
      );
      await assertFails(
        setDoc(
          doc(devDb, "apps", "spoofed-manual-verification"),
          makeAppDoc({
            ownerVerifiedAt: Timestamp.now(),
            ownerVerificationMethod: "manual",
            ownerVerifiedBy: "dev-2",
            ownerVerificationReason: "self-verified",
          }),
        ),
      );
    });

    it("allows developers to update own app metadata but blocks changing protected fields", async () => {
      const ownerDb = testEnv.authenticatedContext("dev-1").firestore();
      const appRef = doc(ownerDb, "apps", "app-pending");

      await assertSucceeds(
        updateDoc(appRef, {
          tagline: "Updated tagline",
          updatedAt: Timestamp.now(),
        }),
      );

      await assertFails(
        updateDoc(appRef, { status: "approved", updatedAt: Timestamp.now() }),
      );
      await assertFails(
        updateDoc(appRef, { featured: true, updatedAt: Timestamp.now() }),
      );
      await assertFails(
        updateDoc(appRef, {
          moderationNote: "Self-cleared",
          updatedAt: Timestamp.now(),
        }),
      );
      await assertFails(
        updateDoc(appRef, { ratingAvg: 5, updatedAt: Timestamp.now() }),
      );
      await assertFails(
        updateDoc(appRef, { ratingCount: 100, updatedAt: Timestamp.now() }),
      );
      await assertFails(
        updateDoc(appRef, { ownerId: "dev-2", updatedAt: Timestamp.now() }),
      );
      await assertFails(
        updateDoc(appRef, {
          ownerVerifiedAt: Timestamp.now(),
          ownerVerifiedDomain: "attacker.example",
          updatedAt: Timestamp.now(),
        }),
      );
      await assertFails(
        updateDoc(appRef, {
          ownerVerificationMethod: "manual",
          ownerVerifiedBy: "dev-1",
          ownerVerificationReason: "self-verified",
          updatedAt: Timestamp.now(),
        }),
      );
    });

    it("allows developers to keep editing their app after server manual verification or revocation without altering verification fields", async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.firestore();
        await setDoc(
          doc(db, "apps", "app-manual-verified"),
          makeAppDoc({
            ownerId: "dev-1",
            status: "approved",
            ownerVerifiedAt: Timestamp.now(),
            ownerVerifiedDomain: null,
            ownerVerificationMethod: "manual",
            ownerVerifiedBy: "admin-1",
            ownerVerificationReason: "Verified via official repository",
          }),
        );
        await setDoc(
          doc(db, "apps", "app-revoked"),
          makeAppDoc({
            ownerId: "dev-1",
            status: "approved",
            ownerVerifiedAt: null,
            ownerVerifiedDomain: null,
            ownerVerificationMethod: null,
            ownerVerifiedBy: null,
            ownerVerificationReason: null,
          }),
        );
      });

      const ownerDb = testEnv.authenticatedContext("dev-1").firestore();
      await assertSucceeds(
        updateDoc(doc(ownerDb, "apps", "app-manual-verified"), {
          tagline: "Updated tagline after manual verification",
          status: "pending",
          featured: false,
          updatedAt: Timestamp.now(),
        }),
      );
      await assertSucceeds(
        updateDoc(doc(ownerDb, "apps", "app-revoked"), {
          tagline: "Updated tagline after revocation",
          status: "pending",
          featured: false,
          updatedAt: Timestamp.now(),
        }),
      );
      await assertFails(
        updateDoc(doc(ownerDb, "apps", "app-manual-verified"), {
          ownerVerificationReason: "Tampered reason",
          updatedAt: Timestamp.now(),
        }),
      );
    });

    it("allows admins to moderate status, moderationNote, and featured", async () => {
      const adminDb = testEnv
        .authenticatedContext("admin-1", { admin: true })
        .firestore();

      await assertSucceeds(
        updateDoc(doc(adminDb, "apps", "app-pending"), {
          status: "approved",
          moderationNote: "Looks great",
          featured: true,
          updatedAt: Timestamp.now(),
        }),
      );

      // Admin can reject an approved app with feedback and unfeature it
      await assertSucceeds(
        updateDoc(doc(adminDb, "apps", "app-approved"), {
          status: "rejected",
          moderationNote: "Download link returned 404",
          featured: false,
          updatedAt: Timestamp.now(),
        }),
      );
    });

    it("enforces developer ownership boundaries for queries, create fields, updates, and deletes", async () => {
      const ownerDb = testEnv.authenticatedContext("dev-1").firestore();
      const otherDb = testEnv.authenticatedContext("dev-2").firestore();

      // Developer can list their own apps (including pending & rejected)
      await assertSucceeds(
        getDocs(
          query(collection(ownerDb, "apps"), where("ownerId", "==", "dev-1")),
        ),
      );

      // Other developer cannot query dev-1's apps
      await assertFails(
        getDocs(
          query(collection(otherDb, "apps"), where("ownerId", "==", "dev-1")),
        ),
      );

      // Developer cannot create with pre-populated moderationNote or fake ratings
      await assertFails(
        setDoc(
          doc(otherDb, "apps", "bad-note"),
          makeAppDoc({ ownerId: "dev-2", moderationNote: "Pre-approved" }),
        ),
      );
      await assertFails(
        setDoc(
          doc(otherDb, "apps", "bad-rating"),
          makeAppDoc({ ownerId: "dev-2", ratingAvg: 5, ratingCount: 10 }),
        ),
      );

      // Non-owner non-admin cannot update or delete another developer's app
      await assertFails(
        updateDoc(doc(otherDb, "apps", "app-pending"), {
          tagline: "Hijacked tagline",
          updatedAt: Timestamp.now(),
        }),
      );
      await assertFails(
        updateDoc(doc(otherDb, "apps", "app-pending"), {
          status: "approved",
          updatedAt: Timestamp.now(),
        }),
      );
      await assertFails(deleteDoc(doc(otherDb, "apps", "app-pending")));

      // Owner can delete their own app
      await assertSucceeds(deleteDoc(doc(ownerDb, "apps", "app-rejected")));
    });

    it("validates optional websiteUrl and preserves backwards compatibility for docs without websiteUrl", async () => {
      const devDb = testEnv.authenticatedContext("dev-2").firestore();
      const ownerDb = testEnv.authenticatedContext("dev-1").firestore();
      const adminDb = testEnv
        .authenticatedContext("admin-1", { admin: true })
        .firestore();

      // Creating with a valid https or http websiteUrl succeeds
      await assertSucceeds(
        setDoc(
          doc(devDb, "apps", "app-with-website"),
          makeAppDoc({
            ownerId: "dev-2",
            websiteUrl: "https://atelier.example.com",
          }),
        ),
      );
      await assertSucceeds(
        setDoc(
          doc(devDb, "apps", "app-with-http-website"),
          makeAppDoc({
            ownerId: "dev-2",
            websiteUrl: "http://atelier.example.com",
          }),
        ),
      );
      // Creating with null websiteUrl succeeds
      await assertSucceeds(
        setDoc(
          doc(devDb, "apps", "app-with-null-website"),
          makeAppDoc({
            ownerId: "dev-2",
            websiteUrl: null,
          }),
        ),
      );

      // Rejects invalid non-http websiteUrl schemes and oversized URLs on create
      await assertFails(
        setDoc(
          doc(devDb, "apps", "bad-website-js"),
          makeAppDoc({
            ownerId: "dev-2",
            websiteUrl: "javascript:alert(1)",
          }),
        ),
      );
      await assertFails(
        setDoc(
          doc(devDb, "apps", "bad-website-ftp"),
          makeAppDoc({
            ownerId: "dev-2",
            websiteUrl: "ftp://example.com",
          }),
        ),
      );
      await assertFails(
        setDoc(
          doc(devDb, "apps", "bad-website-long"),
          makeAppDoc({
            ownerId: "dev-2",
            websiteUrl: `https://example.com/${"a".repeat(2040)}`,
          }),
        ),
      );

      // Existing legacy doc (app-pending has no websiteUrl key) can be updated and moderated without adding websiteUrl
      await assertSucceeds(
        updateDoc(doc(ownerDb, "apps", "app-pending"), {
          tagline: "Updated without websiteUrl",
          updatedAt: Timestamp.now(),
        }),
      );
      await assertSucceeds(
        updateDoc(doc(adminDb, "apps", "app-pending"), {
          status: "approved",
          moderationNote: "Approved legacy doc",
          updatedAt: Timestamp.now(),
        }),
      );

      // Legacy doc can also add a valid websiteUrl on update, while invalid websiteUrl is rejected
      await assertFails(
        updateDoc(doc(ownerDb, "apps", "app-pending"), {
          websiteUrl: "javascript:alert(1)",
          updatedAt: Timestamp.now(),
        }),
      );
      await assertSucceeds(
        updateDoc(doc(ownerDb, "apps", "app-pending"), {
          websiteUrl: "https://atelier.example.com",
          status: "pending",
          updatedAt: Timestamp.now(),
        }),
      );
    });
  });

  describe("users collection", () => {
    it("allows user to create/update own profile as role=user and prevents privilege escalation", async () => {
      const userDb = testEnv.authenticatedContext("user-1").firestore();
      const otherDb = testEnv.authenticatedContext("user-2").firestore();

      // Cannot create with role=admin
      await assertFails(
        setDoc(doc(userDb, "users", "user-1"), makeUserDoc({ role: "admin" })),
      );

      // Valid create with role=user
      await assertSucceeds(
        setDoc(doc(userDb, "users", "user-1"), makeUserDoc({ role: "user" })),
      );

      // Other users cannot read private user doc
      await assertFails(getDoc(doc(otherDb, "users", "user-1")));

      // Owner can update displayName
      await assertSucceeds(
        updateDoc(doc(userDb, "users", "user-1"), {
          displayName: "Ada Byron",
          updatedAt: Timestamp.now(),
        }),
      );

      // Owner cannot escalate role on update
      await assertFails(
        updateDoc(doc(userDb, "users", "user-1"), {
          role: "admin",
          updatedAt: Timestamp.now(),
        }),
      );
    });
  });

  describe("favoriteLists collection", () => {
    it("enforces strict owner-only read and write", async () => {
      const user1Db = testEnv.authenticatedContext("user-1").firestore();
      const user2Db = testEnv.authenticatedContext("user-2").firestore();
      const anonDb = testEnv.unauthenticatedContext().firestore();

      await assertSucceeds(
        setDoc(doc(user1Db, "favoriteLists", "list-1"), makeFavoriteListDoc()),
      );
      await assertSucceeds(getDoc(doc(user1Db, "favoriteLists", "list-1")));

      // Unauthenticated and other users are denied
      await assertFails(getDoc(doc(anonDb, "favoriteLists", "list-1")));
      await assertFails(getDoc(doc(user2Db, "favoriteLists", "list-1")));
      await assertFails(
        updateDoc(doc(user2Db, "favoriteLists", "list-1"), {
          name: "Hijacked",
          updatedAt: Timestamp.now(),
        }),
      );
      await assertFails(deleteDoc(doc(user2Db, "favoriteLists", "list-1")));

      // Owner cannot transfer ownership
      await assertFails(
        updateDoc(doc(user1Db, "favoriteLists", "list-1"), {
          ownerId: "user-2",
          updatedAt: Timestamp.now(),
        }),
      );

      // Owner cannot create a list on behalf of another user or exceed 200 apps
      await assertFails(
        setDoc(
          doc(user1Db, "favoriteLists", "list-spoof"),
          makeFavoriteListDoc({ ownerId: "user-2" }),
        ),
      );
      await assertFails(
        setDoc(
          doc(user1Db, "favoriteLists", "list-oversized"),
          makeFavoriteListDoc({
            appIds: Array.from({ length: 201 }, (_, i) => `app-${i}`),
          }),
        ),
      );

      // Owner can query their own lists; other users cannot query them
      await assertSucceeds(
        getDocs(
          query(
            collection(user1Db, "favoriteLists"),
            where("ownerId", "==", "user-1"),
          ),
        ),
      );
      await assertFails(
        getDocs(
          query(
            collection(user2Db, "favoriteLists"),
            where("ownerId", "==", "user-1"),
          ),
        ),
      );

      // Owner can update and delete
      await assertSucceeds(
        updateDoc(doc(user1Db, "favoriteLists", "list-1"), {
          name: "Curated Favorites",
          appIds: ["app-approved", "app-second"],
          updatedAt: Timestamp.now(),
        }),
      );
      const longestIds = Array.from({ length: 200 }, () => "a".repeat(128));
      await assertSucceeds(
        updateDoc(doc(user1Db, "favoriteLists", "list-1"), { appIds: longestIds, updatedAt: Timestamp.now() }),
      );
      await assertFails(
        updateDoc(doc(user1Db, "favoriteLists", "list-1"), { appIds: ["a".repeat(30_000)], updatedAt: Timestamp.now() }),
      );
      await assertSucceeds(deleteDoc(doc(user1Db, "favoriteLists", "list-1")));
    });
  });

  describe("reviews collection", () => {
    it("gives clients no access; reviews go through the server", async () => {
      const userDb = testEnv.authenticatedContext("user-1").firestore();
      const adminDb = testEnv
        .authenticatedContext("admin-1", { admin: true })
        .firestore();
      const anonDb = testEnv.unauthenticatedContext().firestore();
      const reviewId = "app-approved_user-1";

      await assertFails(setDoc(doc(userDb, "reviews", reviewId), makeReviewDoc()));
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), "reviews", reviewId), makeReviewDoc());
      });
      for (const db of [anonDb, userDb, adminDb]) {
        await assertFails(getDoc(doc(db, "reviews", reviewId)));
        await assertFails(
          getDocs(query(collection(db, "reviews"), where("appId", "==", "app-approved"))),
        );
      }
      await assertFails(
        updateDoc(doc(userDb, "reviews", reviewId), { rating: 4, updatedAt: Timestamp.now() }),
      );
      await assertFails(deleteDoc(doc(userDb, "reviews", reviewId)));
      await assertFails(deleteDoc(doc(adminDb, "reviews", reviewId)));
    });
  });

  describe("server-only review records", () => {
    it("keeps listing requests, claims, and rate-limit records unreadable and unwritable to Firebase clients", async () => {
      const anonDb = testEnv.unauthenticatedContext().firestore();
      const userDb = testEnv.authenticatedContext("owner-1").firestore();
      const adminDb = testEnv.authenticatedContext("admin-1", { admin: true }).firestore();
      for (const db of [anonDb, userDb, adminDb]) {
        for (const collectionName of ["listingRequests", "ownerClaims", "ownerClaimRateLimits"]) {
          await assertFails(getDocs(collection(db, collectionName)));
          await assertFails(setDoc(doc(db, collectionName, "test-record"), { status: "open" }));
        }
      }
    });
  });
});
