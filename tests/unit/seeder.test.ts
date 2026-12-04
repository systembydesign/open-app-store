import { describe, expect, it, vi } from "vitest";
import { PwaParserError, type ParsedPwaMetadata } from "@/lib/pwa-parser";
import {
  deduplicateCandidates,
  enrichCandidates,
  extractOpenAppStoreAppUrl,
  extractOpenAppStoreDetailPaths,
  extractPwaDirectoryUrls,
  extractPwaStoreAppUrl,
  extractPwaStoreDetailPaths,
  formatSeedSummary,
  harvestAllSources,
  isIgnoredCandidateUrl,
  normalizeAppUrl,
  parseSeedCliArgs,
  runSeedImport,
  SeedCliHelpError,
  seedAppsToStore,
  SYSTEM_SEEDER_OWNER_ID,
  type EnrichedCandidate,
  type ExistingAppSnapshot,
  type NormalizedCandidate,
  type SeededAppDocumentData,
  type SeederStoreAdapter,
} from "@/lib/seeder";
import { appSubmissionSchema } from "@/types";

const PUBLIC_DNS_LOOKUP = async () => [{ address: "93.184.216.34", family: 4 }];

function makeResponse(body: string, status = 200, contentType = "text/html"): Response {
  return new Response(body, {
    status,
    headers: { "content-type": contentType },
  });
}

function makeParsedMeta(overrides: Partial<ParsedPwaMetadata> = {}): ParsedPwaMetadata {
  return {
    canonicalUrl: "https://excalidraw.com",
    manifestUrl: "https://excalidraw.com/manifest.json",
    name: "Excalidraw",
    suggestedSlug: "excalidraw",
    tagline: "Virtual whiteboard for sketching hand-drawn like diagrams.",
    description: "Virtual whiteboard for sketching hand-drawn like diagrams.",
    iconUrl: "https://excalidraw.com/icon-512.png",
    screenshots: ["https://excalidraw.com/screenshot-1.png"],
    themeColor: "#121212",
    suggestedCategory: "design",
    offlineCapable: true,
    warnings: [],
    ...overrides,
  };
}

function createInMemoryStore(initial: ExistingAppSnapshot[] = []): {
  adapter: SeederStoreAdapter;
  docs: Map<string, ExistingAppSnapshot>;
  createSpy: ReturnType<typeof vi.fn>;
  updateSpy: ReturnType<typeof vi.fn>;
} {
  const docs = new Map<string, ExistingAppSnapshot>();
  for (const app of initial) {
    docs.set(app.id, { ...app, platforms: { ...app.platforms }, screenshots: [...app.screenshots] });
  }

  const createSpy = vi.fn(async (docId: string, data: SeededAppDocumentData) => {
    docs.set(docId, {
      id: docId,
      ...data,
    });
  });

  const updateSpy = vi.fn(async (docId: string, data: Partial<SeededAppDocumentData>) => {
    const existing = docs.get(docId);
    if (!existing) {
      throw new Error(`Missing doc ${docId}`);
    }
    docs.set(docId, {
      ...existing,
      ...data,
    });
  });

  return {
    adapter: {
      listExistingApps: async () =>
        Array.from(docs.values()).map((d) => ({
          ...d,
          platforms: { ...d.platforms },
          screenshots: [...d.screenshots],
        })),
      createApp: createSpy,
      updateApp: updateSpy,
    },
    docs,
    createSpy,
    updateSpy,
  };
}

describe("seeder URL normalization and deduplication", () => {
  it("canonicalizes host, www prefix, ports, trailing slash, hash, and tracking params", () => {
    expect(
      normalizeAppUrl(
        "HTTPS://WWW.Excalidraw.COM:443/?utm_source=pwa-directory&utm_medium=referral&ref=home&b=2&a=1#hero",
      ),
    ).toBe("https://excalidraw.com?a=1&b=2");

    expect(normalizeAppUrl("https://www.squoosh.app/")).toBe("https://squoosh.app");
    expect(normalizeAppUrl("https://app.example.com/play///?fbclid=123")).toBe(
      "https://app.example.com/play",
    );
    expect(normalizeAppUrl("http://example.org:80/")).toBe("http://example.org");
    expect(normalizeAppUrl("https://example.org:8443/app/")).toBe(
      "https://example.org:8443/app",
    );
  });

  it("rejects non-HTTP(S) and malformed URLs", () => {
    expect(normalizeAppUrl("")).toBeNull();
    expect(normalizeAppUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeAppUrl("mailto:test@example.com")).toBeNull();
    expect(normalizeAppUrl("ftp://files.example.com")).toBeNull();
    expect(normalizeAppUrl("not a url")).toBeNull();
  });

  it("deduplicates across sources and tracks all discovering sources", () => {
    const deduped = deduplicateCandidates([
      { rawUrl: "https://www.excalidraw.com/?utm_source=dir", source: "pwa-directory" },
      { rawUrl: "https://excalidraw.com/#top", source: "pwastore" },
      { rawUrl: "https://squoosh.app/", source: "openappstore" },
      { rawUrl: "https://Excalidraw.com/", source: "openappstore" },
      { rawUrl: "mailto:invalid@example.com", source: "pwa-directory" },
    ]);

    expect(deduped).toHaveLength(2);
    expect(deduped[0]).toEqual({
      canonicalUrl: "https://excalidraw.com",
      rawUrls: [
        "https://www.excalidraw.com/?utm_source=dir",
        "https://excalidraw.com/#top",
        "https://Excalidraw.com/",
      ],
      sources: ["pwa-directory", "pwastore", "openappstore"],
    });
    expect(deduped[1]).toEqual({
      canonicalUrl: "https://squoosh.app",
      rawUrls: ["https://squoosh.app/"],
      sources: ["openappstore"],
    });
  });
});

describe("seeder directory harvesters (fixtures, no live network)", () => {
  it("extracts external app URLs from pwa-directory RSC payload and ignores internal/asset URLs", () => {
    const fixture = `
      <script>
        self.__next_f.push([1,"{\"url\":\"https://pwa.directory/directory/excalidraw\",\"name\":\"Excalidraw\"}"]);
        self.__next_f.push([1,"{\"url\":\"https://excalidraw.com/\",\"icon\":\"https://excalidraw.com/icon-512.png\"}"]);
        self.__next_f.push([1,"{\"url\":\"https://squoosh.app\",\"logo\":{\"url\":\"https://squoosh.app/logo.svg\"}}"]);
      </script>
      <a href="https://webapps.directory/directory/category/Utilities">Utilities</a>
      <a href="https://photopea.com/">Photopea</a>
      <a href="https://twitter.com/intent/tweet?url=https://pwa.directory">Share</a>
    `;

    const urls = extractPwaDirectoryUrls(fixture);
    expect(urls).toEqual([
      "https://excalidraw.com/",
      "https://squoosh.app",
      "https://photopea.com/",
    ]);
  });

  it("extracts detail paths and app URLs from pwastore fixtures", () => {
    const listingHtml = `
      <a href="/app/vapor-boy">Vapor Boy</a>
      <a href="/app/excalidraw">Excalidraw</a>
      <a href="https://pwastore.io/app/vapor-boy">Duplicate</a>
    `;
    expect(extractPwaStoreDetailPaths(listingHtml)).toEqual([
      "/app/vapor-boy",
      "/app/excalidraw",
    ]);

    const detailWithSameAs = `
      <script type="application/ld+json">
        {"@type":"SoftwareApplication","name":"Vapor Boy","sameAs":"https://vaporboy.net/"}
      </script>
    `;
    expect(extractPwaStoreAppUrl(detailWithSameAs)).toBe("https://vaporboy.net/");

    const detailWithManifestOnly = `
      <script>{"manifestUrl":"https://squoosh.app/manifest.json"}</script>
    `;
    expect(extractPwaStoreAppUrl(detailWithManifestOnly)).toBe("https://squoosh.app");
  });

  it("extracts detail paths and Website URLs from openappstore fixtures while filtering non-app links", () => {
    const listingHtml = `
      <script type="application/ld+json">
        {"@type":"ItemList","itemListElement":[{"url":"https://openappstore.openflip.in/app/sarath-ai"}]}
      </script>
      <a href="/app/docflow">DocFlow</a>
    `;
    expect(extractOpenAppStoreDetailPaths(listingHtml)).toEqual([
      "/app/sarath-ai",
      "/app/docflow",
    ]);

    const detailHtml = `
      <a href="https://cdn.jsdelivr.net/npm/font-awesome/css/all.min.css">CSS</a>
      <a href="https://storage.vercel-storage.com/app.apk">Download APK</a>
      <a href="https://play.google.com/store/apps/details?id=com.example">Play Store</a>
      <a href="https://wa.me/?text=share">WhatsApp</a>
      <a href="https://sarath.openflip.in/" target="_blank"><i class="fa-globe"></i> Website</a>
    `;
    expect(extractOpenAppStoreAppUrl(detailHtml)).toBe("https://sarath.openflip.in/");
  });

  it("filters out internal, CDN, asset, and social share URLs", () => {
    expect(isIgnoredCandidateUrl("https://pwa.directory/about", ["pwa.directory"])).toBe(true);
    expect(isIgnoredCandidateUrl("https://cdn.jsdelivr.net/pkg.js", [])).toBe(true);
    expect(isIgnoredCandidateUrl("https://example.com/app.apk", [])).toBe(true);
    expect(isIgnoredCandidateUrl("https://example.com/icon.png", [])).toBe(true);
    expect(isIgnoredCandidateUrl("https://x.com/intent/tweet?text=hi", [])).toBe(true);
    expect(isIgnoredCandidateUrl("https://x.com/", [])).toBe(false);
    expect(isIgnoredCandidateUrl("https://excalidraw.com/", ["pwa.directory"])).toBe(false);
  });

  it("handles unreachable directories gracefully with warnings instead of crashing", async () => {
    const mockFetch = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url === "https://pwa.directory/directory") {
        return makeResponse(`{"url":"https://excalidraw.com/"}`);
      }
      if (url === "https://pwastore.io/") {
        return makeResponse("Service Unavailable", 503);
      }
      if (url === "https://openappstore.openflip.in/") {
        return makeResponse(`<a href="/app/demo">Demo</a>`);
      }
      if (url === "https://openappstore.openflip.in/app/demo") {
        return makeResponse(`<a href="https://demo.example.com/">Website</a>`);
      }
      return makeResponse("Not Found", 404);
    });

    const result = await harvestAllSources(
      ["pwa-directory", "pwastore", "openappstore"],
      {
        fetchFn: mockFetch,
        lookupFn: PUBLIC_DNS_LOOKUP,
      },
    );

    expect(result.discoveredBySource).toEqual({
      "pwa-directory": 1,
      pwastore: 0,
      openappstore: 1,
    });
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]?.source).toBe("pwastore");
    expect(result.candidates).toEqual([
      { rawUrl: "https://excalidraw.com/", source: "pwa-directory" },
      { rawUrl: "https://demo.example.com/", source: "openappstore" },
    ]);
  });
});

describe("seeder enrichment and dead-link skipping", () => {
  it("enriches valid PWAs and skips dead/unreachable/incomplete candidates with clear reasons", async () => {
    const candidates: NormalizedCandidate[] = [
      {
        canonicalUrl: "https://excalidraw.com",
        rawUrls: ["https://excalidraw.com/"],
        sources: ["pwa-directory", "pwastore"],
      },
      {
        canonicalUrl: "https://dead-404.example.com",
        rawUrls: ["https://dead-404.example.com"],
        sources: ["pwa-directory"],
      },
      {
        canonicalUrl: "https://slow-timeout.example.com",
        rawUrls: ["https://slow-timeout.example.com"],
        sources: ["pwastore"],
      },
      {
        canonicalUrl: "https://127.0.0.1",
        rawUrls: ["https://127.0.0.1"],
        sources: ["openappstore"],
      },
      {
        canonicalUrl: "https://no-icon.example.com",
        rawUrls: ["https://no-icon.example.com"],
        sources: ["openappstore"],
      },
    ];

    const parseFn = vi.fn(async (url: string): Promise<ParsedPwaMetadata> => {
      if (url === "https://excalidraw.com") {
        return makeParsedMeta();
      }
      if (url === "https://dead-404.example.com") {
        throw new PwaParserError("HTTP_ERROR", "Target URL responded with HTTP 404.", 404);
      }
      if (url === "https://slow-timeout.example.com") {
        throw new PwaParserError("TIMEOUT", "Request timed out after 8000ms.");
      }
      if (url === "https://127.0.0.1") {
        throw new PwaParserError("SSRF_BLOCKED", "Private IP blocked.");
      }
      return makeParsedMeta({
        canonicalUrl: url,
        name: "No Icon App",
        iconUrl: null,
      });
    });

    const result = await enrichCandidates(candidates, {
      concurrency: 3,
      parseFn,
    });

    expect(result.enriched).toHaveLength(1);
    const app = result.enriched[0]!.app;
    expect(appSubmissionSchema.safeParse(app).success).toBe(true);
    expect(app.status).toBe("approved");
    expect(app.pricing).toBe("unknown");
    expect(app.languages).toBeUndefined();
    expect(app.featured).toBe(false);
    expect(app.ownerId).toBe(SYSTEM_SEEDER_OWNER_ID);
    expect(app.importedFrom).toBe("pwa-directory,pwastore");

    expect(result.skipped).toHaveLength(4);
    expect(result.skipped.map((s) => s.reason)).toEqual([
      "http_error",
      "timeout",
      "ssrf_blocked",
      "missing_metadata",
    ]);
  });
});

describe("seeder idempotent Firestore writer", () => {
  function makeEnriched(overrides: Partial<SeededAppDocumentData> = {}): EnrichedCandidate {
    const app: SeededAppDocumentData = {
      slug: "excalidraw",
      name: "Excalidraw",
      tagline: "Hand-drawn diagramming whiteboard.",
      description: "Hand-drawn diagramming whiteboard.",
      iconUrl: "https://excalidraw.com/icon-512.png",
      screenshots: [],
      platforms: {
        pwa: {
          url: "https://excalidraw.com",
          manifestUrl: "https://excalidraw.com/manifest.json",
          offlineCapable: true,
        },
      },
      websiteUrl: null,
      category: "design",
      pricing: "free",
      isOpenSource: false,
      repoUrl: null,
      license: null,
      themeColor: "#121212",
      status: "approved",
      moderationNote: null,
      featured: false,
      ownerId: SYSTEM_SEEDER_OWNER_ID,
      ratingAvg: 0,
      ratingCount: 0,
      importedFrom: "pwa-directory",
      ...overrides,
    };
    return {
      canonicalUrl: app.platforms.pwa?.url ?? "https://excalidraw.com",
      sources: ["pwa-directory"],
      app,
      warnings: [],
    };
  }

  it("creates new apps on first run and is idempotent on re-runs", async () => {
    const store = createInMemoryStore();
    const batch = [makeEnriched()];

    const first = await seedAppsToStore(batch, store.adapter);
    expect(first).toMatchObject({
      created: 1,
      updated: 0,
      unchanged: 0,
      preservedCurated: 0,
    });
    expect(store.createSpy).toHaveBeenCalledTimes(1);

    const second = await seedAppsToStore(batch, store.adapter);
    expect(second).toMatchObject({
      created: 0,
      updated: 0,
      unchanged: 1,
      preservedCurated: 0,
    });
    expect(store.createSpy).toHaveBeenCalledTimes(1);
    expect(store.updateSpy).toHaveBeenCalledTimes(0);
  });

  it("updates seeder-owned non-featured apps when metadata changes and merges sources", async () => {
    const existing: ExistingAppSnapshot = {
      id: "excalidraw",
      ...makeEnriched().app,
      ratingAvg: 4.8,
      ratingCount: 42,
    };
    const store = createInMemoryStore([existing]);

    const updatedIncoming = makeEnriched({
      tagline: "Updated whiteboard tagline.",
      importedFrom: "pwastore",
    });

    const summary = await seedAppsToStore([updatedIncoming], store.adapter);
    expect(summary).toMatchObject({
      created: 0,
      updated: 1,
      unchanged: 0,
      preservedCurated: 0,
    });
    expect(store.updateSpy.mock.calls[0]?.[1]).not.toHaveProperty("languages");
    const doc = store.docs.get("excalidraw")!;
    expect(doc.tagline).toBe("Updated whiteboard tagline.");
    expect(doc.importedFrom).toBe("pwa-directory,pwastore");
    expect(doc.ratingAvg).toBe(4.8);
    expect(doc.ratingCount).toBe(42);
  });

  it("never overwrites manually curated (non-seeder) or featured apps", async () => {
    const curatedByDeveloper: ExistingAppSnapshot = {
      id: "excalidraw",
      ...makeEnriched().app,
      name: "Excalidraw (Curated)",
      ownerId: "dev-user-123",
      featured: false,
    };
    const featuredSeederApp: ExistingAppSnapshot = {
      id: "squoosh",
      ...makeEnriched({
        slug: "squoosh",
        name: "Squoosh Editorial Pick",
        platforms: { pwa: { url: "https://squoosh.app" } },
      }).app,
      ownerId: SYSTEM_SEEDER_OWNER_ID,
      featured: true,
    };

    const store = createInMemoryStore([curatedByDeveloper, featuredSeederApp]);

    const summary = await seedAppsToStore(
      [
        makeEnriched({ name: "Overwritten Name" }),
        makeEnriched({
          slug: "squoosh",
          name: "Overwritten Squoosh",
          platforms: { pwa: { url: "https://squoosh.app" } },
        }),
      ],
      store.adapter,
    );

    expect(summary).toMatchObject({
      created: 0,
      updated: 0,
      unchanged: 0,
      preservedCurated: 2,
    });
    expect(store.createSpy).not.toHaveBeenCalled();
    expect(store.updateSpy).not.toHaveBeenCalled();
    expect(store.docs.get("excalidraw")?.name).toBe("Excalidraw (Curated)");
    expect(store.docs.get("squoosh")?.name).toBe("Squoosh Editorial Pick");
  });

  it("resolves slug collisions for distinct apps by appending a numeric suffix", async () => {
    const existingOtherApp: ExistingAppSnapshot = {
      id: "notes",
      ...makeEnriched({
        slug: "notes",
        name: "Notes One",
        platforms: { pwa: { url: "https://notes-one.example.com" } },
      }).app,
    };
    const store = createInMemoryStore([existingOtherApp]);

    const summary = await seedAppsToStore(
      [
        makeEnriched({
          slug: "notes",
          name: "Notes Two",
          platforms: { pwa: { url: "https://notes-two.example.com" } },
        }),
      ],
      store.adapter,
    );

    expect(summary.created).toBe(1);
    expect(summary.results[0]?.slug).toBe("notes-2");
    expect(store.docs.has("notes-2")).toBe(true);
  });
});

describe("seeder CLI argument parsing and dry-run summary", () => {
  it("parses defaults and supported flags", () => {
    expect(parseSeedCliArgs([])).toEqual({
      dryRun: false,
      limit: null,
      source: "all",
      concurrency: 4,
    });

    expect(
      parseSeedCliArgs([
        "--dry-run",
        "--limit",
        "10",
        "--source",
        "pwastore",
        "--concurrency",
        "6",
      ]),
    ).toEqual({
      dryRun: true,
      limit: 10,
      source: "pwastore",
      concurrency: 6,
    });

    expect(
      parseSeedCliArgs([
        "--limit=5",
        "--source=pwa-directory",
        "--concurrency=2",
      ]),
    ).toEqual({
      dryRun: false,
      limit: 5,
      source: "pwa-directory",
      concurrency: 2,
    });
  });

  it("throws descriptive errors on invalid CLI arguments and HelpError on --help", () => {
    expect(() => parseSeedCliArgs(["--help"])).toThrow(SeedCliHelpError);
    expect(() => parseSeedCliArgs(["--limit", "0"])).toThrow(/--limit/);
    expect(() => parseSeedCliArgs(["--source", "unknown"])).toThrow(/--source/);
    expect(() => parseSeedCliArgs(["--concurrency", "20"])).toThrow(/--concurrency/);
    expect(() => parseSeedCliArgs(["--bogus"])).toThrow(/Unknown CLI option/);
  });

  it("runs end-to-end dry-run without touching Firestore and formats a structured summary", async () => {
    const store = createInMemoryStore();
    const mockFetch = vi.fn(async (input: string | URL) => {
      const url = String(input);
      if (url === "https://pwa.directory/directory") {
        return makeResponse(
          `{"url":"https://excalidraw.com/"}{"url":"https://broken.example.com/"}`,
        );
      }
      return makeResponse("Not Found", 404);
    });

    const summary = await runSeedImport(
      {
        dryRun: true,
        limit: 5,
        source: "pwa-directory",
        concurrency: 2,
      },
      {
        fetchFn: mockFetch,
        lookupFn: PUBLIC_DNS_LOOKUP,
        storeAdapter: store.adapter,
        parseFn: async (url) => {
          if (url === "https://excalidraw.com") {
            return makeParsedMeta();
          }
          throw new PwaParserError("HTTP_ERROR", "Target URL responded with HTTP 404.", 404);
        },
      },
    );

    expect(summary.discoveredBySource["pwa-directory"]).toBe(2);
    expect(summary.deduplicatedCount).toBe(2);
    expect(summary.enrichedCount).toBe(1);
    expect(summary.skippedCount).toBe(1);
    expect(summary.skippedByReason.http_error).toBe(1);
    expect(store.createSpy).not.toHaveBeenCalled();

    const report = formatSeedSummary(summary);
    expect(report).toContain("DRY RUN (no Firestore writes)");
    expect(report).toContain("pwa-directory");
    expect(report).toContain("Enriched (valid):  1");
    expect(report).toContain("Skipped / dead:    1");
    expect(report).toContain("Excalidraw (excalidraw)");
  });
});
