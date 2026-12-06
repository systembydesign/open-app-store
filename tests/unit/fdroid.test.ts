import { describe, expect, it, vi, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";
import { PlatformActionBar } from "@/components/apps/PlatformActionBar";
import { OwnerStatus } from "@/components/apps/OwnerStatus";
import { auditIndex, destinationUrl, imageUrl, plainText, selectPilot, selectProduction, updatedWithin24Months, validateBatch, fingerprint, type PilotBatch } from "@/lib/fdroid/metadata";
import { assertPilotEmulator, importPilot } from "@/lib/fdroid/store";
import type { Firestore } from "firebase-admin/firestore";
import { assertProductionTarget, importProduction, planProduction } from "@/lib/fdroid/production";

const now = Date.parse("2026-12-01T00:00:00Z");
function makeIndex() {
  return { repo: { timestamp: now }, packages: Object.fromEntries(Array.from({ length: 60 }, (_, i) => {
    const id = `org.example.app${i}`;
    return [id, { metadata: {
      name: { "en-US": `App ${i}` }, summary: { "en-US": "A useful app" },
      description: { "en-US": `<p>${"Useful description. ".repeat(12)}</p><script>alert(1)</script>` },
      categories: [i % 3 === 0 ? "Finance Manager" : i % 3 === 1 ? "Science & Education" : "Board Game"],
      license: "MIT", sourceCode: "https://github.com/example/app", lastUpdated: now,
      ...(i % 2 ? { authorName: "Supplied Author" } : {}),
      icon: { "en-US": { name: `/${id}/en-US/icon.png` } },
      screenshots: { phone: { "en-US": [{ name: `/${id}/en-US/phoneScreenshots/1.png` }] } },
    }, versions: { v1: { added: now } } }];
  })) };
}
function batch(index = makeIndex()) { return selectPilot(index, "a".repeat(64)); }
function fakeStore() {
  const docs = new Map<string, Record<string, unknown>>();
  const ref = (id: string) => ({ id });
  const db = { collection: (name: string) => ({ id: name, doc: (id: string) => ref(`${name}/${id}`), get: async () => ({ docs: [...docs].filter(([key]) => key.startsWith(`${name}/`)).map(([key, data]) => ({ id: key.slice(name.length + 1), data: () => data, ref: ref(key) })) }) }),
    runTransaction: async (fn: (tx: unknown) => unknown) => fn({
      get: async (r: { id: string }) => r.id === "apps" ? {
        docs: [...docs].filter(([key]) => key.startsWith("apps/")).map(([key, data]) => ({ id: key.slice(5), data: () => data, ref: ref(key) })),
      } : { exists: docs.has(r.id), get: (field: string) => docs.get(r.id)?.[field] },
      create: (r: { id: string }, data: Record<string, unknown>) => { if (docs.has(r.id)) throw new Error("Exists"); docs.set(r.id, data); },
      set: (r: { id: string }, data: Record<string, unknown>) => docs.set(r.id, data),
      delete: (r: { id: string }) => docs.delete(r.id),
    }),
  } as unknown as Firestore;
  return { docs, db };
}
afterEach(() => vi.unstubAllEnvs());

describe("F-Droid pilot metadata", () => {
  it("selects exactly 50 deterministically across categories without fabricated developers or ownership", () => {
    const a = batch();
    const reversed = makeIndex(); reversed.packages = Object.fromEntries(Object.entries(reversed.packages).reverse());
    expect(selectPilot(reversed, "a".repeat(64))).toEqual(a);
    validateBatch(a);
    expect(a.apps).toHaveLength(50);
    expect(new Set(a.apps.map((app) => app.category)).size).toBe(3);
    expect(a.apps.some((app) => app.fdroid.developer === null)).toBe(true);
    for (const app of a.apps) {
      expect(app.ownerVerifiedAt).toBeNull();
      expect(app.pricing).toBe("unknown");
      expect(app.description).not.toContain("<script");
      expect(app.description).not.toContain("alert(1)");
    }
  });
  it("rejects insufficient, stale and flagged releases rather than silently importing fewer", () => {
    const index = makeIndex();
    for (const pkg of Object.values(index.packages)) pkg.metadata.lastUpdated = now - 800 * 86400000;
    expect(() => selectPilot(index, "a".repeat(64))).toThrow("Insufficient");
    const flagged = makeIndex();
    for (const pkg of Object.values(flagged.packages)) Object.assign(pkg.versions.v1, { antiFeatures: { KnownVuln: {} } });
    expect(() => selectPilot(flagged, "a".repeat(64))).toThrow("Insufficient");
  });
  it("uses an exact calendar-month cutoff and keeps available listing content eligible", () => {
    const index = makeIndex();
    const cutoff = new Date(now); cutoff.setUTCMonth(cutoff.getUTCMonth() - 24);
    expect(updatedWithin24Months(cutoff.getTime(), now)).toBe(true);
    expect(updatedWithin24Months(cutoff.getTime() - 1, now)).toBe(false);
    expect(updatedWithin24Months(now + 1, now)).toBe(false);
    expect(updatedWithin24Months(Date.parse("2024-02-28T12:00:00Z"), Date.parse("2026-02-28T12:00:00Z"))).toBe(true);
    expect(updatedWithin24Months(Date.parse("2024-02-27T12:00:00Z"), Date.parse("2026-02-28T12:00:00Z"))).toBe(false);
    expect(selectPilot(index, "a".repeat(64)).apps).toHaveLength(50);
    expect(auditIndex(index)).toMatchObject({ eligiblePackages: 60, availableTextMaterials: 180, availableImageUrls: 120 });
  });
  it("converts text without executing HTML and rejects unsafe destination and image URLs", () => {
    expect(plainText('<p>Hi &amp; &#x1F600;</p><script>bad()</script>')).toBe("Hi & 😀");
    for (const url of ["javascript:alert(1)", "data:text/html,test", "https://user:pass@example.org/", "https://127.0.0.1/x", "https://[::1]/", "http://example.org", "https://example.local", "https://example.org/a.apk"]) expect(destinationUrl(url)).toBeNull();
    for (const path of ["//evil.org/a.png", "/org.example.app/../../a.png", "/org.example.app/%2e%2e/a.png", "/org.example.app/a.svg", "/org.example.app/a.apk", "/org.other.app/a.png"]) expect(imageUrl(path, "org.example.app")).toBeNull();
    expect(imageUrl("/org.example.app/en-US/a.png", "org.example.app")).toBe("https://f-droid.org/repo/org.example.app/en-US/a.png");
  });
  it("rejects unsafe saved batches and count changes before writing", () => {
    const a = batch(); a.apps[0]!.iconUrl = "https://evil.org/a.png";
    expect(() => validateBatch(a)).toThrow("Unsafe");
    expect(() => validateBatch({ ...batch(), apps: batch().apps.slice(1) })).toThrow("Invalid");
  });
  it("presents an external View on F-Droid action and unverified owner", () => {
    const app = batch().apps[0]!;
    expect(renderToStaticMarkup(React.createElement(PlatformActionBar, { app }))).toContain("View on F-Droid");
    expect(renderToStaticMarkup(React.createElement(OwnerStatus, { app }))).toContain("Owner unverified");
  });
});

describe("F-Droid pilot writes", () => {
  function local() { vi.stubEnv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8182"); vi.stubEnv("FIREBASE_PROJECT_ID", "demo-fdroid-pilot"); }
  it("refuses cloud and unrelated emulators", () => {
    vi.stubEnv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8080");
    expect(assertPilotEmulator).toThrow("cloud writes are disabled");
  });
  it("is capped, idempotent, creates timestamp fields and protects all edits on rerun and removal", async () => {
    local(); const { db, docs } = fakeStore(); const a = batch();
    expect(await importPilot(db, a)).toMatchObject({ created: 50 });
    expect(await importPilot(db, a)).toMatchObject({ created: 0, preserved: 50 });
    const key = `apps/${a.apps[0]!.id}`;
    const stored = docs.get(key)!;
    expect(stored.id).toBeUndefined();
    expect(stored.createdAt).toHaveProperty("toDate");
    docs.set(key, { ...stored, ownerId: "claimed-owner", name: "Owner edit", ownerVerifiedAt: "2026-12-02" });
    expect(await importPilot(db, a)).toMatchObject({ created: 0, preserved: 50 });
    expect(docs.get(key)?.name).toBe("Owner edit");
    expect(await importPilot(db, a, true)).toMatchObject({ removed: 49, preserved: 1 });
    expect(docs.get(key)?.ownerId).toBe("claimed-owner");
  });
  it("avoids package/source URL duplicates, and refuses a different batch selection", async () => {
    local(); const { db, docs } = fakeStore(); const a = batch();
    docs.set("apps/existing-owner", { ownerId: "real-owner", platforms: { android: { url: a.apps[0]!.fdroid.sourceUrl.slice(0, -1) } } });
    docs.set("apps/existing-package", { ownerId: "real-owner", fdroid: { packageId: a.apps[1]!.fdroid.packageId } });
    expect(await importPilot(db, a)).toMatchObject({ created: 48, preserved: 2 });
    const other: PilotBatch = structuredClone(a); other.indexSha256 = "b".repeat(64);
    await expect(importPilot(db, other)).rejects.toThrow("pinned");
    expect(fingerprint({ b: 2, a: 1 })).toBe(fingerprint({ a: 1, b: 2 }));
  });
});

describe("F-Droid production import safeguards", () => {
  it("produces a read-only dry-run plan with auditable selected IDs and counts", () => {
    const selected = selectProduction(makeIndex(), "a".repeat(64));
    const plan = planProduction(selected);
    expect(plan.selected).toBe(60);
    expect(plan.candidates[0]).toMatchObject({ packageId: expect.stringMatching(/^org\.example/), name: expect.any(String) });
    expect(assertProductionTarget).toThrow();
  });
  it("requires matching explicit project confirmation and rejects emulator/demo targets", () => {
    expect(() => assertProductionTarget("prod-apps", "wrong-project")).toThrow();
    expect(() => assertProductionTarget("demo-open-app-store", "demo-open-app-store")).toThrow();
    vi.stubEnv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8080");
    expect(() => assertProductionTarget("prod-apps", "prod-apps")).toThrow();
  });
  it("preserves existing docs and creates only external image references with no binaries", async () => {
    vi.unstubAllEnvs();
    const { db, docs } = fakeStore();
    const selected = batch();
    const existing = { ownerId: "user-claim", name: "Custom title", ownerVerifiedAt: "verified", featured: true };
    docs.set(`apps/${selected.apps[0]!.id}`, existing);
    const result = await importProduction(db, selected);
    expect(result).toMatchObject({ selected: 50, created: 49, preserved: 1 });
    expect(docs.get(`apps/${selected.apps[0]!.id}`)).toEqual(existing);
    for (const app of selected.apps.slice(1)) {
      const saved = docs.get(`apps/${app.id}`)!;
      expect(saved.iconUrl).toMatch(/^https:\/\/f-droid\.org\/repo\//);
      expect(saved.screenshots).toEqual(expect.arrayContaining([expect.stringMatching(/^https:\/\/f-droid\.org\/repo\//)]));
      expect(JSON.stringify(saved)).not.toMatch(/\.apk|\.aab|\.zip|binary|download/i);
    }
  });
  it("keeps the production selection uncapped while the pilot stays at 50", () => {
    const index = makeIndex();
    expect(selectProduction(index, "a".repeat(64)).apps).toHaveLength(60);
    expect(selectPilot(index, "a".repeat(64)).apps).toHaveLength(50);
  });
});
