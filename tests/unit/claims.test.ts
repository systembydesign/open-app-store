import { describe, expect, it } from "vitest";
import { appDomains, canConsumeClaim, claimTokenTtl, isClaimExpired, normalizeClaimDomain, tokenDigest } from "@/lib/claims";
import { getOwnerLabel } from "@/lib/apps/ownership";

describe("owner claim helpers", () => {
  it("requires a syntactically valid hostname and normalizes case and trailing dot", () => {
    expect(normalizeClaimDomain(" APP.Example.com. ")).toBe("app.example.com");
    expect(() => normalizeClaimDomain("https://example.com")).toThrow();
    expect(() => normalizeClaimDomain("example.com/path")).toThrow();
  });

  it("only accepts exact hostnames present in existing official links", () => {
    const hosts = appDomains({
      websiteUrl: "https://app.example.com/home",
      platforms: { pwa: { url: "https://app.example.com/start" }, web: { url: "https://web.example.org" }, android: { url: "https://play.google.com/store/apps" } },
    });
    expect(hosts).toEqual(["app.example.com", "web.example.org"]);
    expect(hosts).not.toContain("example.com");
    expect(hosts).not.toContain("evil.example.com");
  });

  it("hashes tokens and treats expiry as a one-way time boundary", () => {
    expect(tokenDigest("token")).not.toBe("token");
    expect(claimTokenTtl()).toBe(15 * 60 * 1000);
    expect(isClaimExpired(1000, 1000)).toBe(true);
    expect(isClaimExpired(1001, 1000)).toBe(false);
    expect(canConsumeClaim({ uid: "u1", status: "pending", expiresAtMs: 2000 }, "u1", 1000)).toBe(true);
    expect(canConsumeClaim({ uid: "u1", status: "used", expiresAtMs: 2000 }, "u1", 1000)).toBe(false);
    expect(canConsumeClaim({ uid: "u1", status: "pending", expiresAtMs: 1000 }, "u1", 1000)).toBe(false);
    expect(canConsumeClaim({ uid: "u1", status: "pending", expiresAtMs: 2000 }, "u2", 1000)).toBe(false);
  });

  it("keeps imported provenance visible until the server marks an owner verified", () => {
    expect(getOwnerLabel({ importedFrom: "pwa-directory,pwastore", ownerVerifiedAt: null })).toEqual({ label: "Imported · owner unverified", source: "pwa-directory,pwastore" });
    expect(getOwnerLabel({ importedFrom: "pwa-directory", ownerVerifiedAt: "2026-12-03T08:00:00Z" })).toEqual({ label: "Owner domain verified", source: null });
    expect(getOwnerLabel({ importedFrom: null, ownerVerifiedAt: null })).toBeNull();
  });
});
