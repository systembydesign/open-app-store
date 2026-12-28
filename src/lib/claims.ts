import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { resolveTxt } from "node:dns/promises";
import { isIP } from "node:net";
import { NextResponse } from "next/server";
import { internalErrorResponse } from "@/lib/api-error";
import { getAdminDb } from "@/lib/firebase/admin";

const CLAIMS = "ownerClaims";
const WINDOW_MS = 60 * 60 * 1000;
const TOKEN_TTL_MS = 15 * 60 * 1000;
const TXT_PREFIX = "open-app-store-verification=";
export const SYSTEM_SEEDER_OWNER_ID = "system-seeder";

export function normalizeClaimDomain(input: string): string {
  const domain = input.trim().toLowerCase().replace(/\.$/, "");
  const labels = domain.split(".");
  if (
    domain.length > 253 ||
    !domain.includes(".") ||
    isIP(domain) !== 0 ||
    labels.some((label) => label.length < 1 || label.length > 63 || !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label))
  ) {
    throw new Error("Enter a valid hostname, such as apps.example.com.");
  }
  return domain;
}

export function appDomains(data: Record<string, unknown>): string[] {
  const urls = [data.websiteUrl];
  const platforms = data.platforms && typeof data.platforms === "object" ? data.platforms as Record<string, unknown> : {};
  for (const key of ["pwa", "web"]) {
    const value = platforms[key];
    if (value && typeof value === "object") urls.push((value as Record<string, unknown>).url);
  }
  return [...new Set(urls.flatMap((url) => {
    if (typeof url !== "string") return [];
    try { return [new URL(url).hostname.toLowerCase().replace(/\.$/, "")]; } catch { return []; }
  }))];
}

export function tokenDigest(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isClaimEligibleListing(ownerId: unknown): boolean {
  return ownerId === SYSTEM_SEEDER_OWNER_ID;
}

export class ClaimError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Returns typed claim domain statuses while sanitizing unexpected internal errors. */
export function claimErrorResponse(logLabel: string, publicMessage: string, error: unknown) {
  if (error instanceof ClaimError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  return internalErrorResponse(logLabel, publicMessage, error);
}

export async function assertRateLimit(uid: string, operation: "start" | "request" | "verify") {
  const db = getAdminDb();
  const ref = db.collection("ownerClaimRateLimits").doc(uid);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const now = Date.now();
    const data = snap.data() ?? {};
    const windowStartedAt = typeof data.windowStartedAt === "number" ? data.windowStartedAt : now;
    const countKey = operation === "start" ? "starts" : operation === "request" ? "requests" : "verifications";
    const count = now - windowStartedAt > WINDOW_MS ? 0 : Number(data[countKey] ?? 0);
    const limit = operation === "start" ? 5 : operation === "request" ? 10 : 20;
    if (count >= limit) throw new ClaimError("Rate limit reached. Try again later.", 429);
    tx.set(ref, { windowStartedAt: now - windowStartedAt > WINDOW_MS ? now : windowStartedAt, [countKey]: count + 1 }, { merge: true });
  });
}

export async function hasDnsProofHash(domain: string, expectedHash: string): Promise<boolean> {
  try {
    const records = await resolveTxt(`_openappstore-claim.${domain}`);
    return records.some((parts) => {
      const value = parts.join("");
      if (!value.startsWith(TXT_PREFIX)) return false;
      const actualHash = tokenDigest(value.slice(TXT_PREFIX.length));
      return actualHash.length === expectedHash.length && timingSafeEqual(Buffer.from(actualHash), Buffer.from(expectedHash));
    });
  } catch { return false; }
}

export function newClaimToken() { return randomBytes(32).toString("base64url"); }
export function claimTokenTtl() { return TOKEN_TTL_MS; }
export function isClaimExpired(expiresAtMs: number, now = Date.now()) { return expiresAtMs <= now; }
export function canConsumeClaim(claim: { uid: unknown; status: unknown; expiresAtMs: number }, uid: string, now = Date.now()) {
  return claim.uid === uid && claim.status === "pending" && !isClaimExpired(claim.expiresAtMs, now);
}
export const claimCollectionName = CLAIMS;
