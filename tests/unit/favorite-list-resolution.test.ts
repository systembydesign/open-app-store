import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildCatalogIndex,
  getFavoriteListAppDisplayName,
  getFavoriteListAppHref,
  getFavoriteListAppStatusLabel,
  getUnresolvedListAppIds,
  resolveFavoriteListEntry,
} from "@/lib/lists/helpers";
import type { AppRecord } from "@/types";

function makeApp(overrides: Partial<AppRecord> = {}): AppRecord {
  return {
    id: "8XabmnInGf0zaHmdMljf",
    slug: "klimakterieappen",
    name: "Klimakterieappen",
    tagline: "",
    description: "",
    iconUrl: "https://example.org/icon.png",
    screenshots: [],
    platforms: {},
    websiteUrl: null,
    category: "health",
    pricing: "free",
    isOpenSource: false,
    repoUrl: null,
    license: null,
    themeColor: null,
    status: "approved",
    moderationNote: null,
    featured: false,
    ownerId: "owner-1",
    ratingAvg: 0,
    ratingCount: 0,
    importedFrom: null,
    createdAt: "2026-12-02T20:30:32.000Z",
    updatedAt: "2026-12-03T13:57:07.000Z",
    ...overrides,
  };
}

describe("favorite list app resolution", () => {
  const publicApp = makeApp();
  const catalogIndex = buildCatalogIndex([publicApp]);

  it("resolves catalog apps by document ID and by slug", () => {
    expect(
      resolveFavoriteListEntry(publicApp.id, catalogIndex, new Map()),
    ).toEqual({ kind: "catalog", appId: publicApp.id, app: publicApp });
    expect(
      resolveFavoriteListEntry("klimakterieappen", catalogIndex, new Map()).kind,
    ).toBe("catalog");
  });

  it("does not let a slug shadow another app's document ID", () => {
    const a = makeApp({ id: "doc-a", slug: "doc-b" });
    const b = makeApp({ id: "doc-b", slug: "b", name: "B" });
    const index = buildCatalogIndex([a, b]);
    expect(index.get("doc-b")?.name).toBe("B");
  });

  it("reports IDs missing from the catalog as loading until looked up", () => {
    const missingId = "w0KiRONO3CpJC60xbFKJ";
    const lists = [
      { appIds: [publicApp.id, missingId] },
      { appIds: [missingId] },
    ];
    expect(getUnresolvedListAppIds(lists, catalogIndex, new Map())).toEqual([
      missingId,
    ]);
    expect(
      resolveFavoriteListEntry(missingId, catalogIndex, new Map()).kind,
    ).toBe("loading");

    const looked = new Map<string, AppRecord | null>([[missingId, null]]);
    expect(getUnresolvedListAppIds(lists, catalogIndex, looked)).toEqual([]);
  });

  it("shows apps the viewer may read directly (owner/admin) with name and icon", () => {
    const ownPending = makeApp({
      id: "w0KiRONO3CpJC60xbFKJ",
      slug: "synapse-notes",
      name: "Synapse Note",
      status: "pending",
    });
    const lookups = new Map([[ownPending.id, ownPending]]);
    const entry = resolveFavoriteListEntry(ownPending.id, catalogIndex, lookups);
    expect(entry).toEqual({
      kind: "accessible",
      appId: ownPending.id,
      app: ownPending,
    });
    expect(getFavoriteListAppHref(ownPending)).toBe("/developer");
    expect(getFavoriteListAppStatusLabel(ownPending)).toMatch(/pending/i);
  });

  it("links approved apps missing from a stale catalog to their public page", () => {
    const freshlyApproved = makeApp({ id: "new", slug: "synapse-notes" });
    const entry = resolveFavoriteListEntry(
      "new",
      catalogIndex,
      new Map([["new", freshlyApproved]]),
    );
    expect(entry.kind).toBe("accessible");
    expect(getFavoriteListAppHref(freshlyApproved)).toBe("/apps/synapse-notes");
    expect(getFavoriteListAppStatusLabel(freshlyApproved)).toBeNull();
  });

  it("marks apps as unavailable only when the lookup found nothing readable", () => {
    const entry = resolveFavoriteListEntry(
      "gone",
      catalogIndex,
      new Map([["gone", null]]),
    );
    expect(entry).toEqual({ kind: "unavailable", appId: "gone" });
  });

  it("never falls back to the raw ID as a display name", () => {
    expect(getFavoriteListAppDisplayName(makeApp({ name: "  " }))).toBe(
      "Untitled app",
    );
    expect(getFavoriteListAppDisplayName(null)).toBe("Untitled app");
    expect(getFavoriteListAppDisplayName(publicApp)).toBe("Klimakterieappen");
  });
});

describe("favorite lists page", () => {
  it("regenerates the catalog instead of freezing the build-time snapshot", () => {
    const source = readFileSync(
      path.resolve(import.meta.dirname, "../../src/app/lists/page.tsx"),
      "utf8",
    );
    expect(source).toMatch(/export const revalidate = \d+;/);
  });

  it("never renders the raw app ID as the title of an unavailable entry", () => {
    const source = readFileSync(
      path.resolve(
        import.meta.dirname,
        "../../src/components/lists/FavoriteListsClient.tsx",
      ),
      "utf8",
    );
    expect(source).not.toMatch(/>\s*\{appId\}\s*</);
  });
});
