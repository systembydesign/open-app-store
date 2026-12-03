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
vi.mock("@/lib/apps/queries", () => ({ isFirestoreConfigured: mocks.isFirestoreConfigured }));

import { GET } from "@/app/api/admin/listing-requests/route";
import { PATCH } from "@/app/api/admin/listing-requests/[requestId]/route";

const requestId = "req12345678901234567890";

describe("admin listing request review API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isFirestoreConfigured.mockReturnValue(true);
  });

  it("denies non-admins and does not read the private collection", async () => {
    mocks.verifyRequestUser.mockResolvedValue({ uid: "user-1", admin: false });
    const request = new NextRequest("http://localhost/api/admin/listing-requests");
    const response = await GET(request);
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: "Admin privileges are required to view listing requests." });
    expect(mocks.getAdminDb).not.toHaveBeenCalled();

    const patchRequest = new NextRequest(`http://localhost/api/admin/listing-requests/${requestId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "resolved" }),
    });
    const patchResponse = await PATCH(patchRequest, { params: Promise.resolve({ requestId }) });
    expect(patchResponse.status).toBe(403);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it("lets admins read private requests and record a review status without deleting the listing", async () => {
    mocks.verifyRequestUser.mockResolvedValue({ uid: "admin-1", admin: true });
    const update = vi.fn().mockResolvedValue(undefined);
    const listingRequest = {
      id: requestId,
      data: () => ({ appId: "app-1", uid: "owner-1", kind: "removal", message: "Please remove this listing.", status: "open", createdAt: { toDate: () => new Date("2026-12-01T10:00:00Z") } }),
    };
    const requestQuery = { orderBy: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue({ docs: [listingRequest] }) };
    const requestDoc = { get: vi.fn().mockResolvedValue({ exists: true }), update };
    const appDoc = { get: vi.fn().mockResolvedValue({ data: () => ({ name: "Example App", slug: "example-app" }) }) };
    mocks.getAdminDb.mockReturnValue({ collection: (name: string) => name === "listingRequests" ? { ...requestQuery, doc: vi.fn().mockReturnValue(requestDoc) } : { doc: vi.fn().mockReturnValue(appDoc) } });

    const getResponse = await GET(new NextRequest("http://localhost/api/admin/listing-requests"));
    expect(getResponse.status).toBe(200);
    expect(await getResponse.json()).toMatchObject({ requests: [{ id: requestId, appName: "Example App", uid: "owner-1", message: "Please remove this listing.", status: "open" }] });

    const patchRequest = new NextRequest(`http://localhost/api/admin/listing-requests/${requestId}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "in_review" }),
    });
    const patchResponse = await PATCH(patchRequest, { params: Promise.resolve({ requestId }) });
    expect(patchResponse.status).toBe(200);
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ status: "in_review", reviewedBy: "admin-1" }));
    expect(requestDoc.get).toHaveBeenCalledOnce();
  });
});
