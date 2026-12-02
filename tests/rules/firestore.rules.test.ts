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
      path.resolve(process.cwd(), "firestore.rules"),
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

    it("allows public read ONLY for approved apps", async () => {
      const anonDb = testEnv.unauthenticatedContext().firestore();

      await assertSucceeds(getDoc(doc(anonDb, "apps", "app-approved")));
      await assertFails(getDoc(doc(anonDb, "apps", "app-pending")));
      await assertFails(getDoc(doc(anonDb, "apps", "app-rejected")));

      // Filtered query for approved apps succeeds; unfiltered collection list fails.
      await assertSucceeds(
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

      // Owner can update and delete
      await assertSucceeds(
        updateDoc(doc(user1Db, "favoriteLists", "list-1"), {
          name: "Curated Favorites",
          updatedAt: Timestamp.now(),
        }),
      );
      await assertSucceeds(deleteDoc(doc(user1Db, "favoriteLists", "list-1")));
    });
  });

  describe("reviews collection", () => {
    it("allows public read and restricts write to review author with integer rating 1..5", async () => {
      const user1Db = testEnv.authenticatedContext("user-1").firestore();
      const user2Db = testEnv.authenticatedContext("user-2").firestore();
      const anonDb = testEnv.unauthenticatedContext().firestore();

      // Rejects invalid ratings and spoofed userId
      await assertFails(
        setDoc(
          doc(user1Db, "reviews", "rev-bad-rating-0"),
          makeReviewDoc({ rating: 0 }),
        ),
      );
      await assertFails(
        setDoc(
          doc(user1Db, "reviews", "rev-bad-rating-6"),
          makeReviewDoc({ rating: 6 }),
        ),
      );
      await assertFails(
        setDoc(
          doc(user1Db, "reviews", "rev-bad-rating-float"),
          makeReviewDoc({ rating: 4.5 }),
        ),
      );
      await assertFails(
        setDoc(
          doc(user1Db, "reviews", "rev-spoof"),
          makeReviewDoc({ userId: "user-2" }),
        ),
      );

      // Valid create
      await assertSucceeds(
        setDoc(doc(user1Db, "reviews", "rev-1"), makeReviewDoc()),
      );

      // Public read succeeds
      await assertSucceeds(getDoc(doc(anonDb, "reviews", "rev-1")));

      // Other user cannot update or delete
      await assertFails(
        updateDoc(doc(user2Db, "reviews", "rev-1"), {
          body: "Edited by stranger",
          updatedAt: Timestamp.now(),
        }),
      );
      await assertFails(deleteDoc(doc(user2Db, "reviews", "rev-1")));

      // Author can update and delete
      await assertSucceeds(
        updateDoc(doc(user1Db, "reviews", "rev-1"), {
          rating: 4,
          body: "Updated review",
          updatedAt: Timestamp.now(),
        }),
      );
      await assertSucceeds(deleteDoc(doc(user1Db, "reviews", "rev-1")));
    });
  });
});
