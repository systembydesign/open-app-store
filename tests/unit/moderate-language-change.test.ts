import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  verifyRequestUser: vi.fn(),
  isSlugAvailable: vi.fn(),
  checkPwaApp: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock("@/lib/apps/queries", () => ({ isFirestoreConfigured: () => true }));
vi.mock("@/lib/firebase/request-auth", () => ({
  verifyRequestUser: mocks.verifyRequestUser,
  isDecodedAdmin: (user: { admin?: boolean } | null) => user?.admin === true,
}));
vi.mock("@/lib/apps/slugs", () => ({
  isSlugAvailable: mocks.isSlugAvailable,
  SLUG_TAKEN_MESSAGE: "Slug taken",
}));
vi.mock("@/lib/pwa-parser", () => ({
  checkPwaApp: mocks.checkPwaApp,
}));
vi.mock("@/lib/firebase/admin", () => ({
  getAdminDb: mocks.getAdminDb,
}));

import { POST } from "@/app/api/admin/apps/[appId]/moderate/route";
import { appRevision } from "@/lib/apps/revision";

function makeDb(initial: Record<string, unknown>) {
  let docData = { ...initial };
  const update = vi.fn((_ref, patch: Record<string, unknown>) => {
    docData = { ...docData, ...patch };
  });
  const set = vi.fn();
  const docRef = {
    id: "app-1",
    get: vi.fn(async () => ({ exists: true, data: () => docData })),
  };
  return {
    collection: vi.fn(() => ({ doc: vi.fn(() => docRef) })),
    runTransaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        get: vi.fn(async () => ({ exists: true, data: () => docData })),
        update,
        set,
      }),
    ),
    getData: () => docData,
  };
}

describe("POST /api/admin/apps/[appId]/moderate for language changes", () => {
  const baseApp = {
    slug: "qvitta",
    name: "Qvitta",
    tagline: "Receipt manager",
    description: "Manage receipts",
    iconUrl: "https://app.example/icon.png",
    screenshots: [],
    platforms: { pwa: { url: "https://app.example/" } },
    websiteUrl: "https://app.example/",
    category: "finance",
    pricing: "free",
    languages: ["sv-SE"],
    isOpenSource: false,
    repoUrl: null,
    license: null,
    themeColor: "#141413",
    status: "pending",
    featured: false,
    ownerId: "dev-1",
    ratingAvg: 0,
    ratingCount: 0,
  };

  beforeEach(() => {
    vi.resetAllMocks();
    mocks.verifyRequestUser.mockResolvedValue({ uid: "admin-1", admin: true });
    mocks.isSlugAvailable.mockResolvedValue(true);
  });

  it("approves a pending language change when PWA checks pass with a service-worker warning", async () => {
    const db = makeDb(baseApp);
    mocks.getAdminDb.mockReturnValue(db);
    mocks.checkPwaApp.mockResolvedValue({
      checkedAt: "2026-12-06T00:00:00.000Z",
      passed: true,
      checks: [
        { code: "app-page", status: "pass", message: "Page has app-like content." },
        {
          code: "service-worker",
          status: "warning",
          message: "No service worker registration signal was found in the page HTML; runtime registration may not be detectable.",
        },
      ],
    });

    const req = new NextRequest("http://localhost/api/admin/apps/app-1/moderate", {
      method: "POST",
      body: JSON.stringify({
        status: "approved",
        revision: appRevision(baseApp),
      }),
    });
    const res = await POST(req, { params: Promise.resolve({ appId: "app-1" }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.app.status).toBe("approved");
    expect(body.app.languages).toEqual(["sv-SE"]);
    expect(body.pwaCheck.passed).toBe(true);
    expect(mocks.checkPwaApp).toHaveBeenCalledWith("https://app.example/");
  });

  it("blocks approval when PWA checks report a real placeholder page", async () => {
    const db = makeDb(baseApp);
    mocks.getAdminDb.mockReturnValue(db);
    mocks.checkPwaApp.mockResolvedValue({
      checkedAt: "2026-12-06T00:00:00.000Z",
      passed: false,
      checks: [
        {
          code: "app-page",
          status: "block",
          message: "Page looks like an unfinished placeholder (found placeholder or template text) rather than a usable app.",
        },
      ],
    });

    const req = new NextRequest("http://localhost/api/admin/apps/app-1/moderate", {
      method: "POST",
      body: JSON.stringify({
        status: "approved",
        revision: appRevision(baseApp),
      }),
    });
    const res = await POST(req, { params: Promise.resolve({ appId: "app-1" }) });
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.pwaCheck.passed).toBe(false);
    expect(db.getData().status).toBe("pending");
  });
});
