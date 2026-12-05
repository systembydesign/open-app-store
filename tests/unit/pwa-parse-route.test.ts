import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  verifyRequestUser: vi.fn(),
  consumeQuota: vi.fn(),
  parsePwaMetadata: vi.fn(),
}));

vi.mock("@/lib/firebase/request-auth", () => ({ verifyRequestUser: mocks.verifyRequestUser }));
vi.mock("@/lib/rate-limit", () => ({ PWA_PARSE_LIMIT: "pwa", consumeQuota: mocks.consumeQuota }));
vi.mock("@/lib/pwa-parser", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/pwa-parser")>()),
  parsePwaMetadata: mocks.parsePwaMetadata,
}));

import { POST } from "@/app/api/pwa/parse/route";

const request = () =>
  new NextRequest("http://localhost/api/pwa/parse", {
    method: "POST",
    body: JSON.stringify({ url: "https://app.example/" }),
  });

describe("POST /api/pwa/parse rate limit", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.verifyRequestUser.mockResolvedValue({ uid: "user-1" });
    mocks.consumeQuota.mockResolvedValue({ allowed: true });
    mocks.parsePwaMetadata.mockResolvedValue({ name: "App" });
  });

  it("charges the signed-in user and parses within the limit", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    expect(mocks.consumeQuota).toHaveBeenCalledWith("pwa", "user-1");
  });

  it("returns 429 with Retry-After without fetching the target", async () => {
    mocks.consumeQuota.mockResolvedValue({ allowed: false, retryAfterSeconds: 42 });
    const response = await POST(request());
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("42");
    expect(mocks.parsePwaMetadata).not.toHaveBeenCalled();
  });

  it("fails closed when the limit cannot be checked", async () => {
    mocks.consumeQuota.mockRejectedValue(new Error("firestore down"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(mocks.parsePwaMetadata).not.toHaveBeenCalled();
  });

  it("does not charge unauthenticated requests", async () => {
    mocks.verifyRequestUser.mockResolvedValue(null);
    expect((await POST(request())).status).toBe(401);
    expect(mocks.consumeQuota).not.toHaveBeenCalled();
  });

  it("does not return internal error text", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.parsePwaMetadata.mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.5:443"));
    const response = await POST(request());
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ error: "Failed to parse PWA metadata." });
  });
});
