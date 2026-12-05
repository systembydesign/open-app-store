import { randomUUID } from "node:crypto";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getAdminDb: vi.fn() }));
vi.mock("@/lib/firebase/admin", () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock("@/lib/firebase/request-auth", () => ({
  verifyRequestUser: async () => ({ uid: "admin-transaction-test", admin: true }),
  isDecodedAdmin: () => true,
}));
vi.mock("@/lib/apps/queries", () => ({ isFirestoreConfigured: () => true }));

import { appRevision } from "@/lib/apps/revision";
import { POST } from "@/app/api/admin/apps/[appId]/verification/route";

// Real emulator commits exercise atomicity rather than reproducing transaction
// semantics in a mock. Never allow these tests to connect to production.
describe("owner verification transaction commits", () => {
  const app = initializeApp({ projectId: "demo-open-app-store" }, `verification-${randomUUID()}`);
  const db = getFirestore(app);
  const refs: FirebaseFirestore.DocumentReference[] = [];

  beforeAll(() => {
    if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error("Firestore emulator required");
  });
  afterAll(async () => {
    if (process.env.FIRESTORE_EMULATOR_HOST) await Promise.all(refs.map((ref) => ref.delete()));
    await db.terminate();
    await deleteApp(app);
  });

  it.each(["verify", "revoke"] as const)("rolls back %s when audit creation fails", async (action) => {
    const appRef = db.collection("apps").doc(`transaction-${randomUUID()}`);
    const eventRef = db.collection("ownerVerificationEvents").doc();
    refs.push(appRef, eventRef);
    const original = {
      ownerId: "publisher",
      ownerVerifiedAt: action === "revoke" ? "2026-12-03T10:00:00Z" : null,
      ownerVerificationMethod: action === "revoke" ? "manual" : null,
    };
    await appRef.set(original);
    const revision = appRevision(original);
    await eventRef.create({ original: true });
    mocks.getAdminDb.mockReturnValue({
      collection: (name: string) => name === "ownerVerificationEvents"
        ? { doc: () => eventRef }
        : db.collection(name),
      runTransaction: db.runTransaction.bind(db),
    });
    const response = await POST(new NextRequest(`http://localhost/api/admin/apps/${appRef.id}/verification`, {
      method: "POST",
      body: JSON.stringify({ action, reason: "Transaction rollback test", revision }),
    }), { params: Promise.resolve({ appId: appRef.id }) });
    expect(response.status).toBe(500);
    expect((await appRef.get()).data()).toEqual(original);
    expect((await eventRef.get()).data()).toEqual({ original: true });
  });
});
