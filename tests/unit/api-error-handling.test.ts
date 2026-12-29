import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  verifyRequestUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock("@/lib/firebase/request-auth", () => ({
  verifyRequestUser: mocks.verifyRequestUser,
  isDecodedAdmin: (user: { admin?: boolean } | null) => user?.admin === true,
}));
vi.mock("@/lib/firebase/admin", () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock("@/lib/apps/queries", () => ({ isFirestoreConfigured: () => true }));
vi.mock("@/lib/rate-limit", () => ({
  REVIEW_WRITE_LIMIT: "reviews",
  consumeQuota: vi.fn(async () => ({ allowed: true })),
}));

import { GET as listAdminApps } from "@/app/api/admin/apps/route";
import { POST as moderateApp } from "@/app/api/admin/apps/[appId]/moderate/route";
import { POST as verifyOwner } from "@/app/api/admin/apps/[appId]/verification/route";
import { GET as listRequests } from "@/app/api/admin/listing-requests/route";
import { PATCH as updateRequest } from "@/app/api/admin/listing-requests/[requestId]/route";
import { GET as listReviews, POST as postReview, DELETE as deleteReview } from "@/app/api/apps/[appId]/reviews/route";
import { POST as startClaim } from "@/app/api/claims/route";
import { POST as verifyClaim } from "@/app/api/claims/verify/route";
import { POST as requestListingChange } from "@/app/api/claims/request/route";
import { ClaimError, claimErrorResponse } from "@/lib/claims";

describe("API internal error sanitization & appId validation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.verifyRequestUser.mockResolvedValue({ uid: "admin-1", admin: true, name: "Ada" });
    mocks.getAdminDb.mockReturnValue({
      collection: () => { throw new Error("INTERNAL_FIRESTORE_PATH_SECRET"); },
    });
  });

  it("rejects dot segments and path separators as appId in reviews and moderate routes", async () => {
    for (const badId of [".", "..", "app/other"]) {
      const res = await listReviews(new NextRequest("http://localhost/api/apps/x/reviews"), { params: Promise.resolve({ appId: badId }) });
      expect(res.status).toBe(400);
    }
    const modRes = await moderateApp(
      new NextRequest("http://localhost/api/admin/apps/x/moderate", { method: "POST", body: JSON.stringify({ status: "approved", revision: "r" }) }),
      { params: Promise.resolve({ appId: ".." }) },
    );
    expect(modRes.status).toBe(400);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it("returns generic 500 errors without leaking internal exception messages", async () => {
    const req = new NextRequest("http://localhost/api/test");
    const cases: Array<Promise<Response>> = [
      listReviews(req, { params: Promise.resolve({ appId: "app-1" }) }),
      postReview(new NextRequest("http://localhost/api/test", { method: "POST", body: JSON.stringify({ rating: 5, body: "Great" }) }), { params: Promise.resolve({ appId: "app-1" }) }),
      deleteReview(req, { params: Promise.resolve({ appId: "app-1" }) }),
      listAdminApps(req),
      moderateApp(new NextRequest("http://localhost/api/test", { method: "POST", body: JSON.stringify({ status: "rejected", revision: "r" }) }), { params: Promise.resolve({ appId: "app-1" }) }),
      verifyOwner(new NextRequest("http://localhost/api/test", { method: "POST", body: JSON.stringify({ action: "revoke", reason: "Revoked", revision: "r" }) }), { params: Promise.resolve({ appId: "app-1" }) }),
      listRequests(req),
      updateRequest(new NextRequest("http://localhost/api/test", { method: "PATCH", body: JSON.stringify({ status: "resolved" }) }), { params: Promise.resolve({ requestId: "req12345678901234567890" }) }),
      startClaim(new NextRequest("http://localhost/api/claims", { method: "POST", body: JSON.stringify({ appId: "app-1", domain: "app.example.com" }) })),
      verifyClaim(new NextRequest("http://localhost/api/claims/verify", { method: "POST", body: JSON.stringify({ claimId: "claim12345678901234567890" }) })),
      requestListingChange(new NextRequest("http://localhost/api/claims/request", { method: "POST", body: JSON.stringify({ appId: "app-1", kind: "correction", message: "Please fix this listing title." }) })),
    ];

    for (const promise of cases) {
      const res = await promise;
      expect(res.status).toBe(500);
      const body = await res.json();
      expect(JSON.stringify(body)).not.toContain("INTERNAL_FIRESTORE_PATH_SECRET");
    }

    const domainRes = claimErrorResponse("test:", "fallback", new ClaimError("Rate limit reached.", 429));
    expect(domainRes.status).toBe(429);
    expect(await domainRes.json()).toEqual({ error: "Rate limit reached." });
  });
});
