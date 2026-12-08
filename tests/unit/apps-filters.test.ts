import { describe, expect, it } from "vitest";
import {
  canPromoteAppToHero,
  countActiveFilters,
  filterAndSortApps,
  filterApprovedApps,
  getDiscoverSections,
  hasActiveFilters,
  MAX_HERO_APPS,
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
  it("filters multilingual apps by locale code (with legacy code normalization) and excludes unknown languages", () => {
    const apps = [
      makeApp({ id: "multi", languages: ["en-US", "sv-SE"] }),
      makeApp({ id: "legacy", languages: ["swe"] }),
      makeApp({ id: "unknown" }),
    ];
    expect(filterAndSortApps(apps, { language: "sv-SE" }).map((app) => app.id)).toEqual(["multi", "legacy"]);
    expect(filterAndSortApps(apps, { language: "swe" }).map((app) => app.id)).toEqual(["multi", "legacy"]);
    expect(filterAndSortApps(apps, { language: "en-US" }).map((app) => app.id)).toEqual(["multi"]);
    expect(parseAppFilterParams(serializeAppFilterParams({ language: "sv-SE" })).language).toBe("sv-SE");
    expect(parseAppFilterParams(serializeAppFilterParams({ language: "swe" })).language).toBe("sv-SE");
    expect(parseAppFilterParams({ language: "und" }).language).toBeNull();
  });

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
        ...sections.todaysApps,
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
      language: null,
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
      language: null,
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
      language: null,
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
      language: null,
      sort: "top-rated",
    });
  });
});

describe("Hero gallery selection and promotion cap", () => {
  it("selects up to 6 promoted apps ordered by updatedAt desc and excludes them from todaysApps", () => {
    const promotedApps = Array.from({ length: 8 }, (_, index) =>
      makeApp({
        id: `featured-${index + 1}`,
        slug: `featured-${index + 1}`,
        name: `Featured App ${index + 1}`,
        featured: true,
        ratingAvg: 4.0 + index * 0.1,
        updatedAt: `2026-11-${String(10 + index).padStart(2, "0")}T10:00:00.000Z`,
      }),
    );

    const extraApproved = [
      makeApp({
        id: "regular-1",
        slug: "regular-1",
        name: "Regular App 1",
        featured: false,
        ratingAvg: 4.9,
      }),
      makeApp({
        id: "pending-featured",
        slug: "pending-featured",
        name: "Pending Featured",
        status: "pending",
        featured: true,
        updatedAt: "2026-12-01T10:00:00.000Z",
      }),
    ];

    const sections = getDiscoverSections([...promotedApps, ...extraApproved]);

    expect(MAX_HERO_APPS).toBe(6);
    expect(sections.heroApps).toHaveLength(6);
    expect(sections.heroApps.map((app) => app.id)).toEqual([
      "featured-8",
      "featured-7",
      "featured-6",
      "featured-5",
      "featured-4",
      "featured-3",
    ]);
    expect(sections.appOfTheDay?.id).toBe("featured-8");

    const heroIds = new Set(sections.heroApps.map((app) => app.id));
    expect(sections.todaysApps.every((app) => !heroIds.has(app.id))).toBe(
      true,
    );
    expect(new Set(sections.todaysApps.map((app) => app.id))).toEqual(
      new Set(["featured-2", "featured-1", "regular-1"]),
    );
  });

  it("falls back to top 6 approved apps (preferring screenshots and ratings) when 0 apps are promoted", () => {
    const apps = [
      makeApp({
        id: "no-shot-high",
        slug: "no-shot-high",
        name: "No Shot High",
        featured: false,
        screenshots: [],
        ratingAvg: 5.0,
        ratingCount: 50,
      }),
      makeApp({
        id: "shot-mid",
        slug: "shot-mid",
        name: "Shot Mid",
        featured: false,
        screenshots: ["/catalog/a.png"],
        ratingAvg: 4.5,
        ratingCount: 20,
      }),
      makeApp({
        id: "shot-top",
        slug: "shot-top",
        name: "Shot Top",
        featured: false,
        screenshots: ["/catalog/b.png"],
        ratingAvg: 4.9,
        ratingCount: 80,
      }),
      ...Array.from({ length: 5 }, (_, index) =>
        makeApp({
          id: `extra-${index + 1}`,
          slug: `extra-${index + 1}`,
          name: `Extra ${index + 1}`,
          featured: false,
          screenshots: [],
          ratingAvg: 4.0 + index * 0.1,
        }),
      ),
    ];

    const sections = getDiscoverSections(apps);
    expect(sections.heroApps).toHaveLength(6);
    expect(sections.heroApps[0]?.id).toBe("shot-top");
    expect(sections.heroApps[1]?.id).toBe("shot-mid");
    expect(sections.heroApps[2]?.id).toBe("no-shot-high");

    const heroIds = new Set(sections.heroApps.map((app) => app.id));
    expect(sections.todaysApps.every((app) => !heroIds.has(app.id))).toBe(
      true,
    );
    expect(sections.todaysApps).toHaveLength(2);
  });

  it("enforces MAX_HERO_APPS (6) in canPromoteAppToHero", () => {
    const sixFeatured = Array.from({ length: MAX_HERO_APPS }, (_, index) =>
      makeApp({
        id: `hero-${index + 1}`,
        status: "approved",
        featured: true,
      }),
    );

    const pendingFeatured = makeApp({
      id: "pending-hero",
      status: "pending",
      featured: true,
    });

    // Under limit: allowed
    expect(
      canPromoteAppToHero([...sixFeatured.slice(0, 5), pendingFeatured], "new"),
    ).toEqual({
      allowed: true,
      featuredCount: 5,
      max: 6,
    });

    // At limit: new app blocked
    expect(canPromoteAppToHero(sixFeatured, "new-app")).toEqual({
      allowed: false,
      featuredCount: 6,
      max: 6,
    });

    // At limit: already-featured app still allowed
    expect(canPromoteAppToHero(sixFeatured, "hero-3")).toEqual({
      allowed: true,
      featuredCount: 6,
      max: 6,
    });
  });

  it("keeps other approved apps visible in heroApps when fewer than 6 apps are promoted", () => {
    const promoted = makeApp({
      id: "promoted-1",
      slug: "promoted-1",
      name: "Promoted One",
      featured: true,
      ratingAvg: 4.1,
      updatedAt: "2026-12-01T10:00:00.000Z",
    });

    const others = Array.from({ length: 7 }, (_, index) =>
      makeApp({
        id: `other-${index + 1}`,
        slug: `other-${index + 1}`,
        name: `Other App ${index + 1}`,
        featured: false,
        screenshots: index < 2 ? ["/catalog/shot.png"] : [],
        ratingAvg: 4.0 + index * 0.1,
      }),
    );

    const sections = getDiscoverSections([promoted, ...others]);

    expect(sections.heroApps).toHaveLength(MAX_HERO_APPS);
    expect(sections.heroApps[0]?.id).toBe("promoted-1");
    expect(sections.heroApps.slice(1).map((app) => app.id)).toEqual([
      "other-2",
      "other-1",
      "other-7",
      "other-6",
      "other-5",
    ]);
    expect(new Set(sections.todaysApps.map((app) => app.id))).toEqual(
      new Set(["other-4", "other-3"]),
    );
  });

  it("prioritizes verified apps alongside promoted apps without hiding unverified or non-promoted apps", () => {
    const promotedUnverified = makeApp({
      id: "promoted-unverified",
      slug: "promoted-unverified",
      name: "Promoted Unverified",
      featured: true,
      ownerVerifiedAt: null,
      ratingAvg: 5.0,
      ratingCount: 100,
      updatedAt: "2026-12-05T10:00:00.000Z",
    });
    const promotedVerified = makeApp({
      id: "promoted-verified",
      slug: "promoted-verified",
      name: "Promoted Verified",
      featured: true,
      ownerVerifiedAt: "2026-12-01T10:00:00.000Z",
      ratingAvg: 4.2,
      ratingCount: 10,
      updatedAt: "2026-12-02T10:00:00.000Z",
    });
    const regularVerified = makeApp({
      id: "regular-verified",
      slug: "regular-verified",
      name: "Regular Verified",
      featured: false,
      ownerVerifiedAt: "2026-12-01T10:00:00.000Z",
      screenshots: [],
      ratingAvg: 3.5,
      ratingCount: 5,
    });
    const regularUnverified = makeApp({
      id: "regular-unverified",
      slug: "regular-unverified",
      name: "Regular Unverified",
      featured: false,
      ownerVerifiedAt: null,
      screenshots: ["/catalog/shot.png"],
      ratingAvg: 4.9,
      ratingCount: 90,
    });

    const catalog = [
      regularUnverified,
      promotedUnverified,
      regularVerified,
      promotedVerified,
    ];

    expect(
      filterAndSortApps(catalog, { sort: "featured" }).map((app) => app.id),
    ).toEqual([
      "promoted-verified",
      "promoted-unverified",
      "regular-verified",
      "regular-unverified",
    ]);

    const sections = getDiscoverSections(catalog);
    expect(sections.heroApps.map((app) => app.id)).toEqual([
      "promoted-verified",
      "promoted-unverified",
      "regular-verified",
      "regular-unverified",
    ]);
  });

  it("counts only approved apps in totalApps and matches the sum of categoryCounts", () => {
    const apps = [
      makeApp({ id: "approved-1", status: "approved", category: "writing" }),
      makeApp({ id: "approved-2", status: "approved", category: "writing" }),
      makeApp({ id: "approved-3", status: "approved", category: "developer-tools" }),
      makeApp({ id: "pending-1", status: "pending", category: "design" }),
      makeApp({ id: "rejected-1", status: "rejected", category: "utilities" }),
    ];

    const sections = getDiscoverSections(apps);
    const categorySum = Object.values(sections.categoryCounts).reduce(
      (sum, count) => sum + (count ?? 0),
      0,
    );

    expect(sections.totalApps).toBe(3);
    expect(sections.totalApps).toBe(categorySum);
    expect(sections.categoryCounts).toEqual({
      writing: 2,
      "developer-tools": 1,
    });
  });
});

describe("Today's apps daily rotation", () => {
  function makeRotationCatalog(): AppRecord[] {
    const heroes = Array.from({ length: MAX_HERO_APPS }, (_, index) =>
      makeApp({
        id: `hero-${index + 1}`,
        slug: `hero-${index + 1}`,
        name: `Hero ${index + 1}`,
        featured: true,
        screenshots: ["/catalog/hero.png"],
        updatedAt: `2026-12-${String(10 + index).padStart(2, "0")}T10:00:00.000Z`,
      }),
    );

    const candidatesWithShots = Array.from({ length: 8 }, (_, index) =>
      makeApp({
        id: `shot-app-${index + 1}`,
        slug: `shot-app-${index + 1}`,
        name: `Shot App ${index + 1}`,
        featured: false,
        screenshots: [`/catalog/shot-${index + 1}.png`],
      }),
    );

    const candidatesWithoutShots = Array.from({ length: 4 }, (_, index) =>
      makeApp({
        id: `plain-app-${index + 1}`,
        slug: `plain-app-${index + 1}`,
        name: `Plain App ${index + 1}`,
        featured: false,
        screenshots: [],
      }),
    );

    const unapproved = [
      makeApp({
        id: "pending-shot",
        slug: "pending-shot",
        status: "pending",
        screenshots: ["/catalog/pending.png"],
      }),
      makeApp({
        id: "rejected-shot",
        slug: "rejected-shot",
        status: "rejected",
        screenshots: ["/catalog/rejected.png"],
      }),
    ];

    return [
      ...heroes,
      ...candidatesWithShots,
      ...candidatesWithoutShots,
      ...unapproved,
    ];
  }

  it("is deterministic within the same UTC day regardless of time or input order", () => {
    const catalog = makeRotationCatalog();
    const morning = getDiscoverSections(
      catalog,
      new Date("2026-12-08T00:05:00.000Z"),
    );
    const lateNight = getDiscoverSections(
      catalog,
      new Date("2026-12-08T23:55:00.000Z"),
    );
    const reversedInput = getDiscoverSections(
      [...catalog].reverse(),
      new Date("2026-12-08T12:00:00.000Z"),
    );

    expect(morning.todaysApps).toHaveLength(3);
    expect(morning.todaysApps.map((app) => app.id)).toEqual(
      lateNight.todaysApps.map((app) => app.id),
    );
    expect(morning.todaysApps.map((app) => app.id)).toEqual(
      reversedInput.todaysApps.map((app) => app.id),
    );
  });

  it("rotates selections across different UTC days", () => {
    const catalog = makeRotationCatalog();
    const dayKeys = [
      "2026-12-08T12:00:00.000Z",
      "2026-12-09T12:00:00.000Z",
      "2026-12-10T12:00:00.000Z",
      "2026-12-11T12:00:00.000Z",
      "2026-12-12T12:00:00.000Z",
    ];

    const selections = dayKeys.map((iso) =>
      getDiscoverSections(catalog, new Date(iso))
        .todaysApps.map((app) => app.id)
        .join(","),
    );

    expect(new Set(selections).size).toBeGreaterThan(1);
  });

  it("excludes heroApps and unapproved apps, and prefers apps with screenshots when at least 3 exist", () => {
    const catalog = makeRotationCatalog();
    const sections = getDiscoverSections(
      catalog,
      new Date("2026-12-08T12:00:00.000Z"),
    );

    const heroIds = new Set(sections.heroApps.map((app) => app.id));
    expect(sections.todaysApps).toHaveLength(3);
    expect(sections.todaysApps.every((app) => !heroIds.has(app.id))).toBe(true);
    expect(
      sections.todaysApps.every((app) => app.status === "approved"),
    ).toBe(true);
    expect(
      sections.todaysApps.every((app) => app.screenshots.length > 0),
    ).toBe(true);
  });

  it("falls back to remaining approved non-hero apps when fewer than 3 have screenshots", () => {
    const heroes = Array.from({ length: MAX_HERO_APPS }, (_, index) =>
      makeApp({
        id: `hero-${index + 1}`,
        slug: `hero-${index + 1}`,
        featured: true,
        screenshots: ["/catalog/hero.png"],
        updatedAt: `2026-12-${String(10 + index).padStart(2, "0")}T10:00:00.000Z`,
      }),
    );

    const twoWithShots = [
      makeApp({
        id: "shot-1",
        slug: "shot-1",
        screenshots: ["/catalog/shot-1.png"],
      }),
      makeApp({
        id: "shot-2",
        slug: "shot-2",
        screenshots: ["/catalog/shot-2.png"],
      }),
    ];

    const threeWithoutShots = [
      makeApp({ id: "plain-1", slug: "plain-1", screenshots: [] }),
      makeApp({ id: "plain-2", slug: "plain-2", screenshots: [] }),
      makeApp({ id: "plain-3", slug: "plain-3", screenshots: [] }),
    ];

    const sections = getDiscoverSections(
      [...heroes, ...twoWithShots, ...threeWithoutShots],
      new Date("2026-12-08T12:00:00.000Z"),
    );

    const heroIds = new Set(sections.heroApps.map((app) => app.id));
    expect(sections.todaysApps).toHaveLength(3);
    expect(sections.todaysApps.every((app) => !heroIds.has(app.id))).toBe(true);
  });
});
