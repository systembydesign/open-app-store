import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Firestore } from "firebase-admin/firestore";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppCard } from "@/components/apps/AppCard";
import { AppIcon } from "@/components/apps/AppIcon";
import AppDetailPage from "@/app/apps/[slug]/page";
import { toPublicApp } from "@/lib/apps/public";
import { getApprovedAppBySlug } from "@/lib/apps/queries";
import { getReviewsForApp } from "@/lib/reviews";
import { filterBrokenLinks } from "@/lib/wikidata/links";
import {
  developersMatch,
  normalizeAppName,
  normalizeAppWebsiteKey,
  normalizeRepoKey,
  parseAndroidPackageFromUrl,
  parseAppleAppStoreIdFromUrl,
  planWikidataMatches,
  type ExistingAppRecord,
} from "@/lib/wikidata/matching";
import {
  mapRawWikidataItem,
  mapWikidataCategory,
  normalizeAppleAppStoreId,
  normalizeGooglePlayPackageId,
  normalizeWikimediaImageUrl,
  recognizeOpenSourceLicense,
  type WikidataCandidate,
} from "@/lib/wikidata/metadata";
import {
  applyWikidataPlan,
  assertProductionTarget,
} from "@/lib/wikidata/production";
import { fetchWikidataItems, WIKIDATA_USER_AGENT } from "@/lib/wikidata/sparql";
import type { AppRecord } from "@/types";

vi.mock("@/lib/apps/queries", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/apps/queries")>();
  return {
    ...actual,
    getApprovedAppBySlug: vi.fn(),
  };
});

vi.mock("@/lib/reviews", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/reviews")>();
  return {
    ...actual,
    getReviewsForApp: vi.fn(async () => []),
  };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  notFound: vi.fn(),
}));

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({
    user: null,
    profile: null,
    loading: false,
    isAdmin: false,
    configured: false,
    signOut: vi.fn(),
  }),
}));

function makeRawItem(overrides: Partial<Parameters<typeof mapRawWikidataItem>[0]> = {}) {
  return {
    qid: "Q4242",
    enLabel: "Signal",
    enDescription: "Encrypted messaging mobile application",
    appStoreIds: ["id874139669"],
    playStoreIds: ["org.thoughtcrime.securesms"],
    icons: ["http://commons.wikimedia.org/wiki/Special:FilePath/Signal-Logo.svg"],
    logos: ["http://commons.wikimedia.org/wiki/Special:FilePath/Fallback-Logo.png"],
    developers: ["Signal Messenger"],
    publishers: ["Signal Foundation"],
    websites: ["https://signal.org"],
    repos: ["https://github.com/signalapp/Signal-Android"],
    fdroidIds: [],
    licenses: ["GNU General Public License, version 3.0"],
    instances: ["mobile app", "instant messaging client"],
    genres: [],
    ...overrides,
  };
}

function makeExistingApp(overrides: Partial<ExistingAppRecord> = {}): ExistingAppRecord {
  return {
    id: "existing-app",
    slug: "existing-app",
    name: "Existing App",
    platforms: {
      pwa: { url: "https://app.example.org" },
    },
    websiteUrl: "https://example.org",
    repoUrl: null,
    ownerVerifiedDomain: null,
    fdroid: null,
    wikidata: null,
    ...overrides,
  };
}

function fakeFirestore(initialApps: Array<[string, Record<string, unknown>]> = []) {
  const docs = new Map<string, Record<string, unknown>>(
    initialApps.map(([id, data]) => [`apps/${id}`, data]),
  );
  const ref = (path: string) => ({ id: path.split("/").pop()!, path });
  const db = {
    collection: (name: string) => ({
      id: name,
      doc: (id: string) => ref(`${name}/${id}`),
      get: async () => ({
        docs: [...docs]
          .filter(([key]) => key.startsWith(`${name}/`))
          .map(([key, data]) => ({
            id: key.slice(name.length + 1),
            data: () => data,
            ref: ref(key),
          })),
      }),
    }),
    runTransaction: async (fn: (tx: unknown) => unknown) =>
      fn({
        get: async (r: { path: string }) => ({
          exists: docs.has(r.path),
          data: () => docs.get(r.path),
          get: (field: string) => docs.get(r.path)?.[field],
        }),
        create: (r: { path: string }, data: Record<string, unknown>) => {
          if (docs.has(r.path)) throw new Error(`Already exists: ${r.path}`);
          docs.set(r.path, data);
        },
        update: (r: { path: string }, patch: Record<string, unknown>) => {
          const current = docs.get(r.path);
          if (!current) throw new Error(`Missing: ${r.path}`);
          const next = structuredClone(current);
          for (const [key, value] of Object.entries(patch)) {
            if (key.includes(".")) {
              const [top, sub] = key.split(".") as [string, string];
              const nested =
                next[top] && typeof next[top] === "object"
                  ? (next[top] as Record<string, unknown>)
                  : {};
              nested[sub] = value;
              next[top] = nested;
            } else {
              next[key] = value;
            }
          }
          docs.set(r.path, next);
        },
      }),
  } as unknown as Firestore;
  return { db, docs };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("Wikidata SPARQL fetcher", () => {
  it("sends a descriptive User-Agent, retries 429/503, filters to allowed entity roots, and merges split query results", async () => {
    let calls = 0;
    const sleepFn = vi.fn(async () => {});
    const fetchFn = vi.fn(async (_input: string | URL, init?: RequestInit) => {
      calls += 1;
      const headers = init?.headers as Record<string, string>;
      expect(headers["User-Agent"]).toBe(WIKIDATA_USER_AGENT);
      const body = decodeURIComponent(String(init?.body ?? ""));
      if (calls === 1) {
        return new Response("rate limited", {
          status: 429,
          headers: { "Retry-After": "1" },
        });
      }
      if (body.includes("?allowedRoot")) {
        return Response.json({
          results: {
            bindings: [
              { item: { type: "uri", value: "http://www.wikidata.org/entity/Q100" } },
            ],
          },
        });
      }
      if (body.includes("?enLabel")) {
        return Response.json({
          results: {
            bindings: [
              {
                item: { type: "uri", value: "http://www.wikidata.org/entity/Q100" },
                enLabel: { type: "literal", value: "Test App" },
                enDescription: { type: "literal", value: "Test description" },
                appStoreId: { type: "literal", value: "12345" },
                playStoreId: { type: "literal", value: "org.example.app" },
                icon: {
                  type: "uri",
                  value: "http://commons.wikimedia.org/wiki/Special:FilePath/Test.svg",
                },
                website: { type: "uri", value: "https://example.org" },
                repo: { type: "uri", value: "https://github.com/example/app" },
              },
              {
                item: { type: "uri", value: "http://www.wikidata.org/entity/Q200" },
                enLabel: { type: "literal", value: "City of Example" },
                enDescription: { type: "literal", value: "Municipality" },
                playStoreId: { type: "literal", value: "org.example.city" },
                logo: {
                  type: "uri",
                  value: "http://commons.wikimedia.org/wiki/Special:FilePath/City.svg",
                },
              },
            ],
          },
        });
      }
      if (body.includes("?devLabel")) {
        return Response.json({
          results: {
            bindings: [
              {
                item: { type: "uri", value: "http://www.wikidata.org/entity/Q100" },
                devLabel: { type: "literal", value: "Example Dev" },
                licenseLabel: { type: "literal", value: "MIT License" },
              },
            ],
          },
        });
      }
      return Response.json({
        results: {
          bindings: [
            {
              item: { type: "uri", value: "http://www.wikidata.org/entity/Q100" },
              instanceLabel: { type: "literal", value: "mobile app" },
            },
            {
              item: { type: "uri", value: "http://www.wikidata.org/entity/Q200" },
              instanceLabel: { type: "literal", value: "city" },
            },
          ],
        },
      });
    });

    const items = await fetchWikidataItems({ fetchFn, sleepFn });
    expect(sleepFn).toHaveBeenCalledWith(1000);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      qid: "Q100",
      enLabel: "Test App",
      appStoreIds: ["12345"],
      playStoreIds: ["org.example.app"],
      developers: ["Example Dev"],
      licenses: ["MIT License"],
      instances: ["mobile app"],
    });
  });
});

describe("Wikidata metadata mapping and safety", () => {
  it("normalizes store IDs, prefers P2910 icons over P154 logos, and rejects unsafe Wikimedia files", () => {
    expect(normalizeAppleAppStoreId("id874139669")).toBe("874139669");
    expect(normalizeAppleAppStoreId("874139669")).toBe("874139669");
    expect(normalizeAppleAppStoreId("abc")).toBeNull();
    expect(normalizeGooglePlayPackageId("org.thoughtcrime.securesms")).toBe(
      "org.thoughtcrime.securesms",
    );
    expect(normalizeGooglePlayPackageId("invalid")).toBeNull();

    expect(
      normalizeWikimediaImageUrl(
        "http://commons.wikimedia.org/wiki/Special:FilePath/Signal-Logo.svg",
      ),
    ).toBe("https://commons.wikimedia.org/wiki/Special:FilePath/Signal-Logo.svg");
    expect(
      normalizeWikimediaImageUrl(
        "https://upload.wikimedia.org/wikipedia/commons/a/ab/Icon.webp",
      ),
    ).toBe("https://upload.wikimedia.org/wikipedia/commons/a/ab/Icon.webp");
    for (const bad of [
      "https://commons.wikimedia.org/wiki/Special:FilePath/Doc.pdf",
      "https://commons.wikimedia.org/wiki/Special:FilePath/Raw.tiff",
      "https://commons.wikimedia.org/wiki/Special:FilePath/Sound.ogg",
      "https://evil.example.com/icon.png",
      "http://upload.wikimedia.org/wikipedia/commons/a/ab/Icon.png",
    ]) {
      expect(normalizeWikimediaImageUrl(bad)).toBeNull();
    }

    const mapped = mapRawWikidataItem(makeRawItem());
    expect(mapped.ok).toBe(true);
    if (!mapped.ok) return;
    expect(mapped.candidate.iconUrl).toBe(
      "https://commons.wikimedia.org/wiki/Special:FilePath/Signal-Logo.svg",
    );
    expect(mapped.candidate.platforms.ios).toEqual({
      url: "https://apps.apple.com/app/id874139669",
      label: "App Store",
    });
    expect(mapped.candidate.platforms.android).toEqual({
      url: "https://play.google.com/store/apps/details?id=org.thoughtcrime.securesms",
      label: "Google Play",
    });
    expect(mapped.candidate.pricing).toBe("unknown");
    expect(mapped.candidate.isOpenSource).toBe(true);
  });

  it("excludes items with Q-ID-only labels and enforces open-source repo+license invariant", () => {
    const qidOnly = mapRawWikidataItem(makeRawItem({ enLabel: "Q4242" }));
    expect(qidOnly.ok).toBe(false);

    const noRepo = mapRawWikidataItem(
      makeRawItem({ repos: [], licenses: ["MIT License"] }),
    );
    expect(noRepo.ok).toBe(true);
    if (noRepo.ok) {
      expect(noRepo.candidate.isOpenSource).toBe(false);
      expect(noRepo.candidate.license).toBeNull();
    }

    const proprietary = mapRawWikidataItem(
      makeRawItem({
        repos: ["https://github.com/example/mirror"],
        licenses: ["proprietary license"],
      }),
    );
    expect(proprietary.ok).toBe(true);
    if (proprietary.ok) {
      expect(proprietary.candidate.isOpenSource).toBe(false);
    }

    expect(recognizeOpenSourceLicense(["Apache Software License 2.0"])).toBe(
      "Apache Software License 2.0",
    );
    expect(recognizeOpenSourceLicense(["freeware"])).toBeNull();
  });

  it("maps games cleanly to games, software to APP_CATEGORIES, and builds fallback description", () => {
    expect(mapWikidataCategory(["video game"], ["puzzle video game"])).toBe("games");
    expect(mapWikidataCategory(["mobile app"], ["instant messaging client"])).toBe(
      "communication",
    );
    expect(mapWikidataCategory(["mobile app"], [])).toBe("other");

    const emptyDesc = mapRawWikidataItem(
      makeRawItem({ enDescription: null, playStoreIds: [] }),
    );
    expect(emptyDesc.ok).toBe(true);
    if (emptyDesc.ok) {
      expect(emptyDesc.candidate.tagline).toBe("Mobile app available on App Store");
    }
  });
});

describe("Wikidata broken-link filtering", () => {
  const safeLookup = async () => [{ address: "93.184.216.34", family: 4 }];
  const noSleep = async () => {};

  function getCandidate(overrides: Partial<Parameters<typeof mapRawWikidataItem>[0]> = {}): WikidataCandidate {
    const res = mapRawWikidataItem(makeRawItem(overrides));
    if (!res.ok) throw new Error("Expected valid candidate");
    return res.candidate;
  }

  it("excludes broken/non-image icons, drops 404 store links, drops broken website/repo, and classifies transient failures", async () => {
    const appOkDropWebAndIos = getCandidate({ qid: "Q1" });
    const appBadIcon = getCandidate({
      qid: "Q2",
      icons: ["https://commons.wikimedia.org/wiki/Special:FilePath/Bad.png"],
    });
    const appNonImageIcon = getCandidate({
      qid: "Q3",
      icons: ["https://commons.wikimedia.org/wiki/Special:FilePath/Html.png"],
    });
    const appTransientStore = getCandidate({
      qid: "Q4",
      appStoreIds: ["999000111"],
      playStoreIds: [],
    });

    const fetchFn = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes("Signal-Logo.svg")) {
        return new Response(null, { status: 302, headers: { location: "https://upload.wikimedia.org/signal.svg" } });
      }
      if (url === "https://upload.wikimedia.org/signal.svg") {
        return new Response(null, { status: 200, headers: { "content-type": "image/svg+xml" } });
      }
      if (url.includes("Bad.png")) {
        return new Response(null, { status: 404 });
      }
      if (url.includes("Html.png")) {
        return new Response(null, { status: 200, headers: { "content-type": "text/html" } });
      }
      if (url.includes("id874139669")) {
        return new Response(null, { status: 410 });
      }
      if (url.includes("id999000111")) {
        return new Response(null, { status: 503 });
      }
      if (url.includes("org.thoughtcrime.securesms")) {
        return new Response(null, { status: 200, headers: { "content-type": "text/html" } });
      }
      if (url.includes("signal.org")) {
        return new Response(null, { status: 404 });
      }
      if (url.includes("github.com")) {
        return new Response(null, { status: 404 });
      }
      return new Response(null, { status: 200 });
    });

    const result = await filterBrokenLinks(
      [appOkDropWebAndIos, appBadIcon, appNonImageIcon, appTransientStore],
      { fetchFn, lookupFn: safeLookup, sleepFn: noSleep, maxRetries: 1 },
    );

    expect(result.verified).toHaveLength(1);
    const verified = result.verified[0]!;
    expect(verified.qid).toBe("Q1");
    expect(verified.platforms.ios).toBeUndefined();
    expect(verified.platforms.android?.url).toContain("org.thoughtcrime.securesms");
    expect(verified.websiteUrl).toBeNull();
    expect(verified.repoUrl).toBeNull();
    expect(verified.isOpenSource).toBe(false);
    expect(verified.license).toBeNull();

    expect(result.excluded.map((e) => e.qid)).toEqual(["Q2", "Q3", "Q4"]);
    expect(result.stats.confirmedBroken404Or410).toBeGreaterThanOrEqual(4);
    expect(result.stats.confirmedBrokenOther).toBeGreaterThanOrEqual(1); // Html.png non-image
    expect(result.stats.transientOrRateLimited).toBeGreaterThanOrEqual(1); // Q4 503
  });

  it("blocks SSRF redirects to loopback or private IPs", async () => {
    const candidate = getCandidate({ qid: "Q9" });
    const fetchFn = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url.includes("Signal-Logo.svg")) {
        return new Response(null, {
          status: 302,
          headers: { location: "https://127.0.0.1/secret.svg" },
        });
      }
      return new Response(null, { status: 200 });
    });

    const result = await filterBrokenLinks([candidate], {
      fetchFn,
      lookupFn: safeLookup,
      sleepFn: noSleep,
    });
    expect(result.verified).toHaveLength(0);
    expect(result.excluded[0]?.reason).toContain("SSRF");
  });
});

describe("Wikidata 3-tier matching & safe Firestore writes", () => {
  function candidate(overrides: Partial<Parameters<typeof mapRawWikidataItem>[0]> = {}): WikidataCandidate {
    const res = mapRawWikidataItem(makeRawItem(overrides));
    if (!res.ok) throw new Error("Expected valid candidate");
    return res.candidate;
  }

  it("extracts identifiers, normalizes repo/website/name keys, and ignores generic hosts", () => {
    expect(
      parseAndroidPackageFromUrl("https://f-droid.org/en/packages/org.fdroid.fdroid/"),
    ).toBe("org.fdroid.fdroid");
    expect(
      parseAndroidPackageFromUrl("https://play.google.com/store/apps/details?id=com.example.app"),
    ).toBe("com.example.app");
    expect(
      parseAppleAppStoreIdFromUrl("https://apps.apple.com/us/app/signal/id874139669"),
    ).toBe("874139669");
    expect(normalizeRepoKey("https://github.com/SignalApp/Signal-Android.git/")).toBe(
      "github.com/signalapp/signal-android",
    );
    expect(normalizeRepoKey("https://github.com/")).toBeNull();
    expect(normalizeAppWebsiteKey("https://www.signal.org/?utm_source=x")).toBe(
      "signal.org",
    );
    expect(normalizeAppWebsiteKey("https://github.com/signalapp")).toBeNull();
    expect(normalizeAppName("Signal for iOS")).toBe("signal");
    expect(normalizeAppName("Atelier Notes (Android)")).toBe("atelier notes");
    expect(
      developersMatch(
        "Signal Messenger",
        makeExistingApp({ fdroid: { developer: "Signal Messenger LLC" } }),
      ),
    ).toBe(true);
  });

  it("matches Tier 1, Tier 2, Tier 3 (name+dev), flags name-only for manual review, and supports --approve-matches", () => {
    const existing: ExistingAppRecord[] = [
      makeExistingApp({
        id: "app-fdroid",
        slug: "signal-fdroid",
        name: "Signal",
        platforms: {
          android: { url: "https://f-droid.org/packages/org.thoughtcrime.securesms/", label: "View on F-Droid" },
          pwa: { url: "https://web.signal.example" },
        },
        fdroid: { packageId: "org.thoughtcrime.securesms", developer: "Signal" },
        websiteUrl: null,
      }),
      makeExistingApp({
        id: "app-repo",
        slug: "repo-match",
        name: "RepoApp",
        platforms: { linux: { url: "https://example.org/linux" } },
        repoUrl: "https://github.com/org/repoapp.git",
        websiteUrl: null,
      }),
      makeExistingApp({
        id: "app-name-dev",
        slug: "namedev",
        name: "Canvas Studio",
        platforms: { pwa: { url: "https://canvas.example.com" } },
        websiteUrl: "https://canvasstudio.dev",
      }),
      makeExistingApp({
        id: "app-name-only",
        slug: "nameonly",
        name: "Aurora",
        platforms: { pwa: { url: "https://aurora-other.example.com" } },
        websiteUrl: "https://aurora-other.example.com",
      }),
    ];

    const cTier1 = candidate({ qid: "Q1" }); // matches app-fdroid via P3418, adds ios ONLY (keeps F-Droid android!)
    const cTier2 = candidate({
      qid: "Q2",
      enLabel: "Repo App",
      appStoreIds: ["111222"],
      playStoreIds: [],
      websites: [],
      repos: ["https://github.com/Org/RepoApp"],
    });
    const cTier3Dev = candidate({
      qid: "Q3",
      enLabel: "Canvas Studio for iOS",
      appStoreIds: ["333444"],
      playStoreIds: [],
      websites: [],
      repos: [],
      developers: ["CanvasStudio"],
      publishers: [],
    });
    const cNameOnly = candidate({
      qid: "Q4",
      enLabel: "Aurora",
      appStoreIds: ["555666"],
      playStoreIds: [],
      websites: ["https://twitter.com/aurora"], // generic host ignored
      repos: [],
      developers: ["Unrelated Co"],
      publishers: [],
    });
    const cNew = candidate({
      qid: "Q5",
      enLabel: "Brand New App",
      appStoreIds: ["777888"],
      playStoreIds: [],
      websites: ["https://brandnew.example.com"],
      repos: [],
      developers: ["New Studio"],
    });

    const plan = planWikidataMatches(
      [cTier1, cTier2, cTier3Dev, cNameOnly, cNew],
      existing,
    );

    expect(plan.enrichments).toHaveLength(3);
    expect(plan.enrichments[0]).toMatchObject({
      tier: "tier1_play_package",
      addedPlatforms: ["ios"],
      existingApp: { id: "app-fdroid" },
    });
    expect(plan.enrichments[1]).toMatchObject({
      tier: "tier2_repo_url",
      addedPlatforms: ["ios"],
      existingApp: { id: "app-repo" },
    });
    expect(plan.enrichments[2]).toMatchObject({
      tier: "tier3_name_and_developer",
      addedPlatforms: ["ios"],
      existingApp: { id: "app-name-dev" },
    });
    expect(plan.manualReviewMatches).toHaveLength(1);
    expect(plan.manualReviewMatches[0]).toMatchObject({
      wikidataQid: "Q4",
      existingAppId: "app-name-only",
    });
    expect(plan.creates).toHaveLength(1);
    expect(plan.creates[0]?.docId).toBe("wikidata-q5");

    // Re-run with --approve-matches overriding Q4 -> "create"
    const approvedPlan = planWikidataMatches([cNameOnly], existing, {
      approveMatches: { Q4: "create" },
    });
    expect(approvedPlan.manualReviewMatches).toHaveLength(0);
    expect(approvedPlan.creates).toHaveLength(1);
    expect(approvedPlan.creates[0]?.docId).toBe("wikidata-q4");
  });

  it("prevents sibling-app false positives on Tier 2 root domains while keeping overlapping PWAs", () => {
    const existing: ExistingAppRecord[] = [
      makeExistingApp({
        id: "fdroid-io-ente-auth",
        slug: "fdroid-io-ente-auth",
        name: "Ente Auth - 2FA Authenticator",
        platforms: { android: { url: "https://f-droid.org/packages/io.ente.auth/" } },
        fdroid: { packageId: "io.ente.auth", developer: "Ente" },
        websiteUrl: "https://ente.io",
      }),
      makeExistingApp({
        id: "fdroid-io-element-x",
        slug: "fdroid-io-element-x",
        name: "Element X - Secure Chat & Call",
        platforms: { android: { url: "https://f-droid.org/packages/io.element.android.x/" } },
        fdroid: { packageId: "io.element.android.x", developer: "Element" },
        websiteUrl: "https://element.io",
      }),
      makeExistingApp({
        id: "geoguessr",
        slug: "geoguessr",
        name: "GeoGuessr - Let's explore the world!",
        platforms: { pwa: { url: "https://www.geoguessr.com" } },
        websiteUrl: "https://www.geoguessr.com",
      }),
      makeExistingApp({
        id: "acme-portal",
        slug: "acme-portal",
        name: "Acme Portal",
        platforms: { pwa: { url: "https://acme.example.com" } },
        websiteUrl: "https://acme.example.com",
      }),
    ];

    const entePhotos = candidate({
      qid: "Q125118851",
      enLabel: "ente Photos",
      appStoreIds: ["1542026904"],
      playStoreIds: ["io.ente.photos"],
      websites: ["https://ente.io"],
      repos: [],
      developers: [],
      publishers: [],
    });
    const elementClassic = candidate({
      qid: "Q47004029",
      enLabel: "Element",
      appStoreIds: ["1083446067"],
      playStoreIds: ["im.vector.app"],
      websites: ["https://element.io"],
      repos: [],
      developers: ["Element Creations Ltd"],
      publishers: [],
    });
    const geoguessr = candidate({
      qid: "Q13576160",
      enLabel: "GeoGuessr",
      appStoreIds: ["1049876497"],
      playStoreIds: ["com.geoguessr.app"],
      websites: ["https://www.geoguessr.com/"],
      repos: [],
      developers: [],
      publishers: [],
    });
    const acmeDivergent = candidate({
      qid: "Q999111",
      enLabel: "Totally Different Product",
      appStoreIds: ["999111222"],
      playStoreIds: [],
      websites: ["https://acme.example.com"],
      repos: [],
      developers: [],
      publishers: [],
    });

    const plan = planWikidataMatches(
      [entePhotos, elementClassic, geoguessr, acmeDivergent],
      existing,
    );

    expect(plan.creates.map((c) => c.candidate.qid)).toEqual([
      "Q125118851",
      "Q47004029",
    ]);
    expect(plan.enrichments).toHaveLength(1);
    expect(plan.enrichments[0]).toMatchObject({
      tier: "tier2_website_url",
      existingApp: { id: "geoguessr" },
      addedPlatforms: ["ios", "android"],
    });
    expect(plan.manualReviewMatches).toHaveLength(1);
    expect(plan.manualReviewMatches[0]).toMatchObject({
      wikidataQid: "Q999111",
      existingAppId: "acme-portal",
      reason: "Bare root-domain website matched without overlapping app name.",
    });
  });

  it("never overwrites existing platforms or owner-verified fields and writes idempotently", async () => {
    const fdroidUrl = "https://f-droid.org/packages/org.thoughtcrime.securesms/";
    const { db, docs } = fakeFirestore([
      [
        "existing-fdroid",
        {
          slug: "signal-fdroid",
          name: "Signal",
          tagline: "Custom tagline",
          description: "Custom description",
          iconUrl: "https://f-droid.org/repo/icon.png",
          screenshots: ["https://f-droid.org/repo/screen.png"],
          platforms: {
            android: { url: fdroidUrl, label: "View on F-Droid" },
          },
          websiteUrl: "https://signal.org",
          category: "communication",
          pricing: "unknown",
          isOpenSource: true,
          repoUrl: "https://github.com/signalapp/Signal-Android",
          license: "GPL-3.0",
          ownerId: "verified-owner-123",
          ownerVerifiedAt: "2026-12-01T00:00:00Z",
          ownerVerifiedDomain: "signal.org",
          fdroid: { packageId: "org.thoughtcrime.securesms", developer: "Signal" },
        },
      ],
    ]);

    const cEnrich = candidate({ qid: "Q1" });
    const cCreate = candidate({
      qid: "Q99",
      enLabel: "Fresh App",
      appStoreIds: ["99999"],
      playStoreIds: [],
      websites: [],
      repos: [],
    });

    const existingRecords = [
      makeExistingApp({
        id: "existing-fdroid",
        slug: "signal-fdroid",
        name: "Signal",
        platforms: { android: { url: fdroidUrl, label: "View on F-Droid" } },
        fdroid: { packageId: "org.thoughtcrime.securesms", developer: "Signal" },
      }),
    ];

    const plan = planWikidataMatches([cEnrich, cCreate], existingRecords);
    const result = await applyWikidataPlan(db, plan, "wikidata-2026-12-07");

    expect(result).toMatchObject({ created: 1, enriched: 1 });
    const enrichedDoc = docs.get("apps/existing-fdroid")!;
    // Existing F-Droid android link and all existing fields remain untouched:
    expect((enrichedDoc.platforms as Record<string, unknown>).android).toEqual({
      url: fdroidUrl,
      label: "View on F-Droid",
    });
    expect((enrichedDoc.platforms as Record<string, unknown>).ios).toEqual({
      url: "https://apps.apple.com/app/id874139669",
      label: "App Store",
    });
    expect(enrichedDoc.name).toBe("Signal");
    expect(enrichedDoc.tagline).toBe("Custom tagline");
    expect(enrichedDoc.ownerId).toBe("verified-owner-123");
    expect(enrichedDoc.ownerVerifiedDomain).toBe("signal.org");
    expect(enrichedDoc.wikidata).toMatchObject({
      qid: "Q1",
      mode: "enriched",
      addedPlatforms: ["ios"],
    });

    const createdDoc = docs.get("apps/wikidata-q99")!;
    expect(createdDoc.ownerId).toBe("system-wikidata-import");
    expect(createdDoc.importedFrom).toBe("wikidata");
    expect(createdDoc.status).toBe("approved");
    expect(createdDoc.featured).toBe(false);
    expect(createdDoc.pricing).toBe("unknown");
    expect(docs.get("slugs/fresh-app-q99")).toEqual({ appId: "wikidata-q99" });

    // Second apply run on the updated state does not duplicate or overwrite:
    const plan2 = planWikidataMatches([cEnrich, cCreate], [
      ...existingRecords,
      makeExistingApp({
        id: "wikidata-q99",
        slug: "fresh-app-q99",
        name: "Fresh App",
        platforms: { ios: { url: "https://apps.apple.com/app/id99999", label: "App Store" } },
        wikidata: { qid: "Q99" },
      }),
    ]);
    // Re-running cEnrich against already-enriched state (if ios wasn't reloaded) still respects tx state:
    const result2 = await applyWikidataPlan(db, plan2, "wikidata-2026-12-07");
    expect(result2.created).toBe(0);
    expect(result2.enriched).toBe(0);

    // Production target guardrails still reject demo/emulator targets:
    vi.stubEnv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8080");
    expect(() => assertProductionTarget("prod-id", "prod-id")).toThrow();
  });
});

describe("Wikidata UI & public projection", () => {
  const baseApp: AppRecord = {
    id: "wikidata-q4242",
    slug: "signal-q4242",
    name: "Signal",
    tagline: "Encrypted messaging app",
    description: "Encrypted messaging app",
    iconUrl: "https://commons.wikimedia.org/wiki/Special:FilePath/Signal-Logo.svg",
    screenshots: [],
    platforms: {
      ios: { url: "https://apps.apple.com/app/id874139669", label: "App Store" },
    },
    websiteUrl: "https://signal.org",
    category: "communication",
    pricing: "unknown",
    languages: [],
    isOpenSource: true,
    repoUrl: "https://github.com/signalapp/Signal-Android",
    license: "GPL-3.0",
    themeColor: null,
    status: "approved",
    moderationNote: null,
    featured: false,
    ownerId: "system-wikidata-import",
    ratingAvg: 0,
    ratingCount: 0,
    importedFrom: "wikidata",
    wikidata: {
      qid: "Q4242",
      sourceUrl: "https://www.wikidata.org/wiki/Q4242",
      developer: "Signal Messenger",
      mode: "imported",
      addedPlatforms: ["ios"],
      batchId: "secret-batch-id",
    },
    ownerVerifiedAt: null,
    ownerVerifiedDomain: null,
    ownerVerificationMethod: null,
    createdAt: "2026-12-07T00:00:00.000Z",
    updatedAt: "2026-12-07T00:00:00.000Z",
  };

  it("projects safe wikidata fields without batchId and hides attribution on AppCard", () => {
    const pub = toPublicApp(baseApp);
    expect(pub.wikidata).toEqual({
      qid: "Q4242",
      sourceUrl: "https://www.wikidata.org/wiki/Q4242",
      developer: "Signal Messenger",
      mode: "imported",
      addedPlatforms: ["ios"],
    });
    expect(JSON.stringify(pub)).not.toContain("secret-batch-id");

    const cardHtml = renderToStaticMarkup(React.createElement(AppCard, { app: pub }));
    expect(cardHtml).not.toContain("Wikidata");
    expect(cardHtml).not.toContain("Wikimedia Commons");

    const iconHtml = renderToStaticMarkup(
      React.createElement(AppIcon, { name: pub.name, iconUrl: pub.iconUrl }),
    );
    expect(iconHtml).toContain("object-contain");
  });

  it("renders Wikidata source attribution on the app detail page for imported and enriched modes", async () => {
    vi.mocked(getReviewsForApp).mockResolvedValue([]);

    vi.mocked(getApprovedAppBySlug).mockResolvedValue(toPublicApp(baseApp));
    const importedHtml = renderToStaticMarkup(
      await AppDetailPage({ params: Promise.resolve({ slug: "signal-q4242" }) }),
    );
    expect(importedHtml).toContain("Developer attribution supplied by Wikidata: Signal Messenger.");
    expect(importedHtml).toContain("This source attribution does not verify ownership.");
    expect(importedHtml).toContain("Wikidata (Q4242)");
    expect(importedHtml).toContain("CC0");
    expect(importedHtml).toContain("Wikimedia Commons");
    expect(importedHtml).toContain("external linking does not grant reuse rights");

    const enrichedApp = toPublicApp({
      ...baseApp,
      wikidata: {
        ...baseApp.wikidata!,
        mode: "enriched",
        addedPlatforms: ["ios", "android"],
      },
    });
    vi.mocked(getApprovedAppBySlug).mockResolvedValue(enrichedApp);
    const enrichedHtml = renderToStaticMarkup(
      await AppDetailPage({ params: Promise.resolve({ slug: "signal-q4242" }) }),
    );
    expect(enrichedHtml).toContain("Additional store links (iOS, Android) matched from");
    expect(enrichedHtml).toContain("Wikidata (Q4242)");
  });
});
