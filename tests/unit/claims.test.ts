import { describe, expect, it } from "vitest";
import { appDomains, canConsumeClaim, claimTokenTtl, isClaimEligibleListing, isClaimExpired, normalizeClaimDomain, tokenDigest } from "@/lib/claims";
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

  it("only permits claims on system-seeder-owned listings, even when another owner's record has provenance", () => {
    expect(isClaimEligibleListing("system-seeder")).toBe(true);
    expect(isClaimEligibleListing("developer-123")).toBe(false);
    expect(isClaimEligibleListing("editorial-curator")).toBe(false);
    // Eligibility intentionally depends on ownerId, never importedFrom alone.
    expect(isClaimEligibleListing({ ownerId: "developer-123", importedFrom: "pwa-directory" })).toBe(false);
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

  it("keeps the unverified owner label independent from provenance until verified and distinguishes manual review from DNS proof", () => {
    expect(getOwnerLabel({ importedFrom: "pwa-directory,pwastore", ownerVerifiedAt: null, ownerVerifiedDomain: null, ownerVerificationMethod: null, websiteUrl: null, platforms: {} })).toEqual({ kind: "owner-unverified", label: "Owner unverified" });
    expect(getOwnerLabel({ importedFrom: "pwa-directory", ownerVerifiedAt: "2026-12-03T08:00:00Z", ownerVerifiedDomain: "app.example.com", ownerVerificationMethod: "dns", websiteUrl: "https://app.example.com", platforms: {} })).toMatchObject({ kind: "verified-domain", label: "Control of app.example.com was verified", stale: false });
    expect(getOwnerLabel({ importedFrom: "pwa-directory", ownerVerifiedAt: "2026-12-03T08:00:00Z", ownerVerifiedDomain: "old.example.com", websiteUrl: "https://new.example.com", platforms: {} })).toMatchObject({ kind: "verified-domain", label: "Control of old.example.com was verified", stale: true });
    expect(getOwnerLabel({ importedFrom: null, ownerVerifiedAt: "2026-12-03T09:00:00Z", ownerVerifiedDomain: null, ownerVerificationMethod: "manual", websiteUrl: "https://app.example.com", platforms: {} })).toEqual({ kind: "verified-manual", label: "Owner verified (manual review)", source: null });
    expect(getOwnerLabel({ importedFrom: null, ownerVerifiedAt: null, ownerVerifiedDomain: null, ownerVerificationMethod: null, websiteUrl: null, platforms: {} })).toEqual({ kind: "owner-unverified", label: "Owner unverified" });
  });
});
