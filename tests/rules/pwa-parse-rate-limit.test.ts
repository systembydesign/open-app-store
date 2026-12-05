import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { assertFails, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getAdminDb: vi.fn() }));
vi.mock("@/lib/firebase/admin", () => ({ getAdminDb: mocks.getAdminDb }));

import { consumeQuota, PWA_PARSE_LIMIT, REVIEW_WRITE_LIMIT } from "@/lib/rate-limit";

describe("PWA parse rate limit", () => {
  const app = initializeApp({ projectId: "demo-open-app-store" }, `pwa-limit-${randomUUID()}`);
  const db = getFirestore(app);
  const uid = `limit-${randomUUID()}`;

  beforeAll(() => {
    if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Firestore emulator required");
    mocks.getAdminDb.mockReturnValue(db);
  });
  afterAll(async () => {
    await db.collection(PWA_PARSE_LIMIT.collection).doc(uid).delete();
    await db.terminate();
    await deleteApp(app);
  });

  it("holds under concurrent calls and resets after the window", async () => {
    const now = Date.now();
    const results = await Promise.all(
      Array.from({ length: PWA_PARSE_LIMIT.max + 3 }, () => consumeQuota(PWA_PARSE_LIMIT, uid, now)),
    );
    expect(results.filter((r) => r.allowed)).toHaveLength(PWA_PARSE_LIMIT.max);
    expect(await consumeQuota(PWA_PARSE_LIMIT, uid, now + 1000)).toEqual({
      allowed: false,
      retryAfterSeconds: PWA_PARSE_LIMIT.windowMs / 1000 - 1,
    });
    expect(await consumeQuota(PWA_PARSE_LIMIT, uid, now + PWA_PARSE_LIMIT.windowMs)).toEqual({ allowed: true });
  });

  it("cannot be read or reset by the limited user", async () => {
    const env = await initializeTestEnvironment({
      projectId: "demo-open-app-store",
      firestore: { rules: readFileSync("firebase/firestore.rules", "utf8") },
    });
    const ref = doc(env.authenticatedContext(uid).firestore(), PWA_PARSE_LIMIT.collection, uid);
    await assertFails(getDoc(ref));
    await assertFails(setDoc(ref, { windowStartedAt: 0, count: 0 }));
    const reviews = doc(env.authenticatedContext(uid).firestore(), REVIEW_WRITE_LIMIT.collection, uid);
    await assertFails(getDoc(reviews));
    await assertFails(setDoc(reviews, { windowStartedAt: 0, count: 0 }));
    await env.cleanup();
  });
});
