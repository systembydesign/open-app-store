import { describe, expect, it } from "vitest";
import {
  countActiveFilters,
  filterAndSortApps,
  filterApprovedApps,
  getDiscoverSections,
  hasActiveFilters,
  parseAppFilterParams,
  SAMPLE_CATALOG_APPS,
  serializeAppFilterParams,
} from "@/lib/apps";
import type { AppRecord } from "@/types";

function makeApp(overrides: Partial<AppRecord> = {}): AppRecord {
  return {
    id: "app-1",
    slug: "app-1",
    name: "Alpha Notes",
    tagline: "Fast offline markdown notebook.",
    description: "A calm writing environment with local sync.",
    iconUrl: "",
    screenshots: [],
    platforms: {
      pwa: { url: "https://alpha.example.org", offlineCapable: true },
      macos: { url: "https://alpha.example.org/mac" },
    },
    websiteUrl: null,
    category: "writing",
    pricing: "free",
    isOpenSource: true,
    repoUrl: "https://github.com/example/alpha",
    license: "MIT",
    themeColor: "#141413",
    status: "approved",
    moderationNote: null,
    featured: false,
    ownerId: "user-1",
    ratingAvg: 4.5,
    ratingCount: 20,
    importedFrom: null,
    createdAt: "2026-11-20T10:00:00.000Z",
    updatedAt: "2026-11-20T10:00:00.000Z",
    ...overrides,
  };
}

const TEST_CATALOG: AppRecord[] = [
  makeApp({
    id: "alpha",
    slug: "alpha-notes",
    name: "Alpha Notes",
    tagline: "Offline markdown notebook for writers.",
    description: "Syncs cleanly via Git and installs as a PWA.",
    category: "writing",
    pricing: "free",
    isOpenSource: true,
    license: "MIT",
    featured: true,
    ratingAvg: 4.9,
    ratingCount: 100,
    createdAt: "2026-11-15T10:00:00.000Z",
    platforms: {
      pwa: { url: "https://alpha.example.org", offlineCapable: true },
      macos: { url: "https://alpha.example.org/mac" },
    },
  }),
  makeApp({
    id: "beta",
    slug: "beta-studio",
    name: "Beta Studio",
    tagline: "Vector design canvas for Linux and Web.",
    description: "Commercial creative suite with cloud collaboration.",
    category: "design",
    pricing: "paid",
    isOpenSource: false,
    repoUrl: null,
    license: null,
    featured: false,
    ratingAvg: 4.2,
    ratingCount: 50,
    createdAt: "2026-11-28T10:00:00.000Z",
    platforms: {
      web: { url: "https://beta.example.com" },
      linux: { url: "https://beta.example.com/linux" },
    },
  }),
  makeApp({
    id: "gamma",
    slug: "gamma-api",
    name: "Gamma API",
    tagline: "Lightweight REST and GraphQL client.",
    description: "Built for developers on Windows, macOS, and Android.",
    category: "developer-tools",
    pricing: "freemium",
    isOpenSource: true,
    license: "Apache-2.0",
    featured: true,
    ratingAvg: 4.7,
    ratingCount: 80,
    createdAt: "2026-11-25T10:00:00.000Z",
    platforms: {
      pwa: { url: "https://gamma.example.org" },
      windows: { url: "https://gamma.example.org/win" },
      android: { url: "https://play.google.com/store/apps/details?id=gamma" },
    },
  }),
  makeApp({
    id: "pending-secret",
    slug: "pending-secret",
    name: "Pending Secret App",
    tagline: "Must never appear publicly.",
    status: "pending",
    featured: true,
    ratingAvg: 5.0,
    ratingCount: 999,
    createdAt: "2026-12-01T10:00:00.000Z",
  }),
  makeApp({
    id: "rejected-spam",
    slug: "rejected-spam",
    name: "Rejected Spam App",
    tagline: "Must never appear publicly either.",
    status: "rejected",
    featured: true,
    ratingAvg: 5.0,
    ratingCount: 999,
    createdAt: "2026-12-01T10:00:00.000Z",
  }),
];

describe("Public app filtering, search, and moderation guardrails", () => {
  it("always excludes pending and rejected apps from public queries and filters", () => {
    const approved = filterApprovedApps(TEST_CATALOG);
    expect(approved.map((a) => a.id)).toEqual(["alpha", "beta", "gamma"]);

    const searched = filterAndSortApps(TEST_CATALOG, { q: "Pending" });
    expect(searched).toHaveLength(0);

    const sections = getDiscoverSections(TEST_CATALOG);
    expect(sections.appOfTheDay?.status).toBe("approved");
    expect(
      [
        sections.appOfTheDay,
        ...sections.editorialPicks,
        ...sections.openSourceHighlights,
        ...sections.recentlyAdded,
      ]
        .filter(Boolean)
        .every((app) => app?.status === "approved"),
    ).toBe(true);
  });

  it("ensures every curated sample catalog entry is approved", () => {
    expect(SAMPLE_CATALOG_APPS.length).toBeGreaterThan(0);
    expect(
      SAMPLE_CATALOG_APPS.every((app) => app.status === "approved"),
    ).toBe(true);
  });

  it("supports multi-token full-text search across name, tagline, description, category, and platforms", () => {
    expect(
      filterAndSortApps(TEST_CATALOG, { q: "offline pwa" }).map((a) => a.id),
    ).toEqual(["alpha"]);

    expect(
      filterAndSortApps(TEST_CATALOG, { q: "graphql android" }).map(
        (a) => a.id,
      ),
    ).toEqual(["gamma"]);

    expect(
      filterAndSortApps(TEST_CATALOG, { q: "design linux" }).map((a) => a.id),
    ).toEqual(["beta"]);
  });

  it("supports combining platform, category, open-source, and pricing filters", () => {
    expect(
      filterAndSortApps(TEST_CATALOG, {
        platform: "pwa",
        openSourceOnly: true,
        pricing: "free",
      }).map((a) => a.id),
    ).toEqual(["alpha"]);

    expect(
      filterAndSortApps(TEST_CATALOG, {
        category: "developer-tools",
        pricing: "freemium",
      }).map((a) => a.id),
    ).toEqual(["gamma"]);

    expect(
      filterAndSortApps(TEST_CATALOG, {
        platform: "linux",
        openSourceOnly: true,
      }),
    ).toHaveLength(0);
  });

  it("sorts by featured, top-rated, and newest deterministically", () => {
    expect(
      filterAndSortApps(TEST_CATALOG, { sort: "featured" }).map((a) => a.id),
    ).toEqual(["alpha", "gamma", "beta"]);

    expect(
      filterAndSortApps(TEST_CATALOG, { sort: "top-rated" }).map((a) => a.id),
    ).toEqual(["alpha", "gamma", "beta"]);

    expect(
      filterAndSortApps(TEST_CATALOG, { sort: "newest" }).map((a) => a.id),
    ).toEqual(["beta", "gamma", "alpha"]);
  });
});

describe("URL filter parsing and serialization", () => {
  it("parses valid query params and ignores invalid enum values", () => {
    const parsed = parseAppFilterParams(
      new URLSearchParams(
        "q=notes&platform=pwa&category=writing&oss=1&pricing=free&sort=newest",
      ),
    );
    expect(parsed).toEqual({
      q: "notes",
      platform: "pwa",
      category: "writing",
      openSourceOnly: true,
      pricing: "free",
      sort: "newest",
    });
    expect(hasActiveFilters(parsed)).toBe(true);
    expect(countActiveFilters(parsed)).toBe(5);

    const fallback = parseAppFilterParams({
      platform: "blackberry",
      category: "not-a-category",
      pricing: "barter",
      sort: "random",
      oss: "0",
    });
    expect(fallback).toEqual({
      q: "",
      platform: null,
      category: null,
      openSourceOnly: false,
      pricing: null,
      sort: "featured",
    });
    expect(hasActiveFilters(fallback)).toBe(false);
    expect(countActiveFilters(fallback)).toBe(0);
  });

  it("serializes filters cleanly and omits default values", () => {
    const empty = serializeAppFilterParams({});
    expect(empty.toString()).toBe("");

    const full = serializeAppFilterParams({
      q: "  atelier ",
      platform: "pwa",
      category: "writing",
      openSourceOnly: true,
      pricing: "free",
      sort: "top-rated",
    });
    expect(full.toString()).toBe(
      "q=atelier&platform=pwa&category=writing&oss=1&pricing=free&sort=top-rated",
    );
    expect(parseAppFilterParams(full)).toEqual({
      q: "atelier",
      platform: "pwa",
      category: "writing",
      openSourceOnly: true,
      pricing: "free",
      sort: "top-rated",
    });
  });
});
