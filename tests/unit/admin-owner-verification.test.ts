import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  verifyRequestUser: vi.fn(),
  getAdminDb: vi.fn(),
  isFirestoreConfigured: vi.fn(),
}));

vi.mock("@/lib/firebase/request-auth", () => ({
  verifyRequestUser: mocks.verifyRequestUser,
  isDecodedAdmin: (user: { admin?: boolean } | null) => user?.admin === true,
}));
vi.mock("@/lib/firebase/admin", () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock("@/lib/apps/queries", () => ({
  isFirestoreConfigured: mocks.isFirestoreConfigured,
}));

vi.mock("@/lib/apps/revision", () => ({
  appRevision: () => "current",
  STALE_REVISION_MESSAGE: "stale",
}));

import { POST } from "@/app/api/admin/apps/[appId]/verification/route";

function setDb(db: { collection: (name: string) => { doc: ReturnType<typeof vi.fn> } }) {
  mocks.getAdminDb.mockReturnValue({
    ...db,
    runTransaction: async (callback: (tx: unknown) => unknown) => callback({
      get: (ref: { get: () => unknown }) => ref.get(),
      update: (ref: { update: (data: unknown) => void }, data: unknown) => ref.update(data),
      create: (ref: { create: (data: unknown) => void }, data: unknown) => ref.create(data),
    }),
  });
}

function makeBaseApp(overrides: Record<string, unknown> = {}) {
  return {
    slug: "focus-notes",
    name: "Focus Notes",
    tagline: "Calm notes",
    description: "A calm note-taking app.",
    iconUrl: "https://example.com/icon.png",
    screenshots: [],
    platforms: { web: { url: "https://focus.example.com" } },
    websiteUrl: "https://focus.example.com",
    category: "productivity",
    pricing: "free",
    isOpenSource: false,
    repoUrl: null,
    license: null,
    themeColor: null,
    status: "approved",
    moderationNote: null,
    featured: false,
    ownerId: "dev-123",
    ratingAvg: 0,
    ratingCount: 0,
    importedFrom: null,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

describe("admin owner verification API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isFirestoreConfigured.mockReturnValue(true);
  });

  it("rejects unauthenticated requests before touching Firestore", async () => {
    mocks.verifyRequestUser.mockResolvedValue(null);
    const request = new NextRequest(
      "http://localhost/api/admin/apps/app-1/verification",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ revision: "current", action: "verify", reason: "Confirmed owner" }),
      },
    );

    const response = await POST(request, {
      params: Promise.resolve({ appId: "app-1" }),
    });
    expect(response.status).toBe(401);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it("denies non-admin listing owners and ordinary users without touching Firestore", async () => {
    mocks.verifyRequestUser.mockResolvedValue({
      uid: "dev-123",
      admin: false,
    });

    for (const action of ["verify", "revoke"] as const) {
      const request = new NextRequest(
        "http://localhost/api/admin/apps/app-1/verification",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            action,
            reason: "Trying to self-verify",
          }),
        },
      );
      const response = await POST(request, {
        params: Promise.resolve({ appId: "app-1" }),
      });
      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({
        error: "Admin privileges are required to manage owner verification.",
      });
    }
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it("requires a non-empty review reason", async () => {
    mocks.verifyRequestUser.mockResolvedValue({
      uid: "admin-1",
      admin: true,
    });

    const request = new NextRequest(
      "http://localhost/api/admin/apps/app-1/verification",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ revision: "current", action: "verify", reason: "ok" }),
      },
    );

    const response = await POST(request, {
      params: Promise.resolve({ appId: "app-1" }),
    });
    expect(response.status).toBe(400);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it("revalidates DNS proof on a transaction retry and discards the stale manual write", async () => {
    mocks.verifyRequestUser.mockResolvedValue({ uid: "admin-1", admin: true });
    const appRef = {};
    const eventRef = {};
    const discardedUpdate = vi.fn();
    const discardedCreate = vi.fn();
    const committedUpdate = vi.fn();
    const committedCreate = vi.fn();
    mocks.getAdminDb.mockReturnValue({
      collection: (name: string) => ({ doc: () => name === "apps" ? appRef : eventRef }),
      runTransaction: async (callback: (tx: unknown) => unknown) => {
        // Firestore can discard a callback's writes on contention and rerun it
        // against the document committed by a concurrent DNS verification.
        await callback({
          get: async () => ({ exists: true, data: () => makeBaseApp() }),
          update: discardedUpdate,
          create: discardedCreate,
        });
        return callback({
          get: async () => ({ exists: true, data: () => makeBaseApp({
            ownerVerifiedAt: "2026-12-03T10:00:00Z",
            ownerVerifiedDomain: "focus.example.com",
            ownerVerificationMethod: "dns",
          }) }),
          update: committedUpdate,
          create: committedCreate,
        });
      },
    });
    const response = await POST(new NextRequest("http://localhost/api/admin/apps/app-1/verification", {
      method: "POST",
      body: JSON.stringify({ revision: "current", action: "verify", reason: "Manual review" }),
    }), { params: Promise.resolve({ appId: "app-1" }) });
    expect(response.status).toBe(409);
    expect(discardedUpdate).toHaveBeenCalledWith(appRef, expect.objectContaining({ ownerVerificationMethod: "manual" }));
    expect(discardedCreate).toHaveBeenCalledWith(eventRef, expect.objectContaining({ action: "verify" }));
    expect(committedUpdate).not.toHaveBeenCalled();
    expect(committedCreate).not.toHaveBeenCalled();
  });

  it("allows admins to manually verify an unverified listing, records audit metadata, and leaves ownerId untouched", async () => {
    mocks.verifyRequestUser.mockResolvedValue({
      uid: "admin-1",
      email: "admin@example.com",
      admin: true,
    });

    const appUpdate = vi.fn().mockResolvedValue(undefined);
    const eventCreate = vi.fn().mockResolvedValue(undefined);
    const appDoc = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => makeBaseApp(),
      }),
      update: appUpdate,
    };
    const eventDoc = { create: eventCreate };

    setDb({
      collection: (name: string) =>
        name === "apps"
          ? { doc: vi.fn().mockReturnValue(appDoc) }
          : { doc: vi.fn().mockReturnValue(eventDoc) },
    });

    const request = new NextRequest(
      "http://localhost/api/admin/apps/app-1/verification",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          revision: "current", action: "verify",
          reason: "Verified publisher via official repository maintainers list",
        }),
      },
    );

    const response = await POST(request, {
      params: Promise.resolve({ appId: "app-1" }),
    });
    expect(response.status).toBe(200);

    const payload = await response.json();
    expect(payload.app).toMatchObject({
      id: "app-1",
      ownerId: "dev-123",
      ownerVerificationMethod: "manual",
      ownerVerifiedDomain: null,
      ownerVerifiedBy: "admin-1",
      ownerVerificationReason:
        "Verified publisher via official repository maintainers list",
    });
    expect(payload.app.ownerVerifiedAt).toBeTruthy();

    expect(appUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        ownerVerifiedDomain: null,
        ownerVerificationMethod: "manual",
        ownerVerifiedBy: "admin-1",
        ownerVerificationReason:
          "Verified publisher via official repository maintainers list",
      }),
    );
    expect(appUpdate.mock.calls[0]?.[0]).not.toHaveProperty("ownerId");

    expect(eventCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        appId: "app-1",
        action: "verify",
        method: "manual",
        reviewerUid: "admin-1",
        reviewerEmail: "admin@example.com",
        reason: "Verified publisher via official repository maintainers list",
      }),
    );
  });

  it("refuses to overwrite DNS domain verification without revoking first", async () => {
    mocks.verifyRequestUser.mockResolvedValue({
      uid: "admin-1",
      admin: true,
    });

    const appUpdate = vi.fn();
    const appDoc = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () =>
          makeBaseApp({
            ownerVerifiedAt: "2026-12-02T10:00:00.000Z",
            ownerVerifiedDomain: "focus.example.com",
          }),
      }),
      update: appUpdate,
    };

    setDb({
      collection: () => ({ doc: vi.fn().mockReturnValue(appDoc) }),
    });

    const request = new NextRequest(
      "http://localhost/api/admin/apps/app-1/verification",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          revision: "current", action: "verify",
          reason: "Attempting manual override",
        }),
      },
    );

    const response = await POST(request, {
      params: Promise.resolve({ appId: "app-1" }),
    });
    expect(response.status).toBe(409);
    expect(appUpdate).not.toHaveBeenCalled();
  });

  it("allows admins to revoke verification and records a revocation audit event", async () => {
    mocks.verifyRequestUser.mockResolvedValue({
      uid: "admin-1",
      email: "admin@example.com",
      admin: true,
    });

    const appUpdate = vi.fn().mockResolvedValue(undefined);
    const eventCreate = vi.fn().mockResolvedValue(undefined);
    const appDoc = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () =>
          makeBaseApp({
            ownerVerifiedAt: "2026-12-02T10:00:00.000Z",
            ownerVerifiedDomain: null,
            ownerVerificationMethod: "manual",
            ownerVerifiedBy: "admin-0",
            ownerVerificationReason: "Initial check",
          }),
      }),
      update: appUpdate,
    };
    const eventDoc = { create: eventCreate };

    setDb({
      collection: (name: string) =>
        name === "apps"
          ? { doc: vi.fn().mockReturnValue(appDoc) }
          : { doc: vi.fn().mockReturnValue(eventDoc) },
    });

    const request = new NextRequest(
      "http://localhost/api/admin/apps/app-1/verification",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          revision: "current", action: "revoke",
          reason: "Publisher domain ownership disputed",
        }),
      },
    );

    const response = await POST(request, {
      params: Promise.resolve({ appId: "app-1" }),
    });
    expect(response.status).toBe(200);

    const payload = await response.json();
    expect(payload.app).toMatchObject({
      id: "app-1",
      ownerId: "dev-123",
      ownerVerifiedAt: null,
      ownerVerifiedDomain: null,
      ownerVerificationMethod: null,
      ownerVerifiedBy: null,
      ownerVerificationReason: null,
    });

    expect(eventCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        appId: "app-1",
        action: "revoke",
        method: "manual",
        reviewerUid: "admin-1",
        reason: "Publisher domain ownership disputed",
        previousVerificationMethod: "manual",
      }),
    );
  });

  it("returns 409 when the listing changed since the admin loaded it", async () => {
    mocks.verifyRequestUser.mockResolvedValue({ uid: "admin-1", admin: true });
    const appUpdate = vi.fn();
    const appDoc = {
      get: vi.fn().mockResolvedValue({ exists: true, data: () => makeBaseApp() }),
      update: appUpdate,
    };
    setDb({ collection: () => ({ doc: vi.fn(() => appDoc) }) });

    const response = await POST(
      new NextRequest("http://localhost/api/admin/apps/app-1/verification", {
        method: "POST",
        body: JSON.stringify({ revision: "outdated", action: "verify", reason: "Confirmed owner" }),
      }),
      { params: Promise.resolve({ appId: "app-1" }) },
    );
    expect(response.status).toBe(409);
    expect(appUpdate).not.toHaveBeenCalled();
  });

  it("returns 409 when revoking a listing that is not verified", async () => {
    mocks.verifyRequestUser.mockResolvedValue({
      uid: "admin-1",
      admin: true,
    });

    const appUpdate = vi.fn();
    const appDoc = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => makeBaseApp(),
      }),
      update: appUpdate,
    };

    setDb({
      collection: () => ({ doc: vi.fn().mockReturnValue(appDoc) }),
    });

    const request = new NextRequest(
      "http://localhost/api/admin/apps/app-1/verification",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          revision: "current", action: "revoke",
          reason: "Nothing to revoke",
        }),
      },
    );

    const response = await POST(request, {
      params: Promise.resolve({ appId: "app-1" }),
    });
    expect(response.status).toBe(409);
    expect(appUpdate).not.toHaveBeenCalled();
  });
});
