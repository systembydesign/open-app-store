import type { AppRecord } from "@/types";

export function getOwnerLabel(
  app: Pick<
    AppRecord,
    | "ownerVerifiedAt"
    | "ownerVerifiedDomain"
    | "ownerVerificationMethod"
    | "importedFrom"
    | "websiteUrl"
    | "platforms"
  >,
) {
  if (app.ownerVerifiedAt) {
    if (app.ownerVerificationMethod === "manual") {
      return {
        kind: "verified-manual" as const,
        label: "Owner verified (manual review)" as const,
        source: null,
      };
    }
    const domain = app.ownerVerifiedDomain;
    if (!domain) return { kind: "missing-domain" as const, label: "Verification hostname unavailable", source: null };
    const linkedHosts = [app.websiteUrl, app.platforms.pwa?.url, app.platforms.web?.url].flatMap((url) => {
      if (!url) return [];
      try { return [new URL(url).hostname.toLowerCase()]; } catch { return []; }
    });
    const stale = !linkedHosts.includes(domain.toLowerCase());
    return { kind: "verified-domain" as const, label: `Control of ${domain} was verified`, source: null, domain, stale };
  }
  return { kind: "owner-unverified" as const, label: "Owner unverified" as const };
}
