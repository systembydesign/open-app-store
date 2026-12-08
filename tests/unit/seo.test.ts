import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/font/google", () => ({
  Inter: () => ({ variable: "--font-inter" }),
  Newsreader: () => ({ variable: "--font-newsreader" }),
}));
import { metadata as adminMetadata } from "@/app/admin/page";
import { metadata as authLayoutMetadata } from "@/app/auth/layout";
import { generateMetadata as generateBrowseMetadata } from "@/app/browse/page";
import { metadata as developerMetadata } from "@/app/developer/page";
import { metadata as developerSubmitMetadata } from "@/app/developer/submit/page";
import { metadata as ipPolicyMetadata } from "@/app/ip-policy/page";
import { metadata as rootMetadata } from "@/app/layout";
import { metadata as listsMetadata } from "@/app/lists/page";
import { GET as getLlmsFullTxt } from "@/app/llms-full.txt/route";
import { GET as getLlmsTxt } from "@/app/llms.txt/route";
import { metadata as homeMetadata } from "@/app/page";
import { metadata as privacyMetadata } from "@/app/privacy/page";
import robots from "@/app/robots";
import sitemap, { parseLastModified } from "@/app/sitemap";
import { metadata as termsMetadata } from "@/app/terms/page";
import {
  buildAppDetailMetadata,
  buildBrowseMetadata,
  parseAppFilterParams,
  SAMPLE_CATALOG_APPS,
} from "@/lib/apps";
import { toPublicApp } from "@/lib/apps/public";
import {
  buildAppJsonLd,
  buildHomeJsonLd,
  DEFAULT_SITE_URL,
  getSiteUrl,
  isRasterImageUrl,
  serializeJsonLd,
  toAbsoluteUrl,
} from "@/lib/seo";

const originalSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;

afterEach(() => {
  if (originalSiteUrl === undefined) {
    delete process.env.NEXT_PUBLIC_SITE_URL;
  } else {
    process.env.NEXT_PUBLIC_SITE_URL = originalSiteUrl;
  }
});

describe("Site URL and raster image helpers", () => {
  it("falls back to production URL when NEXT_PUBLIC_SITE_URL is unset or invalid", () => {
    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect(getSiteUrl()).toBe(DEFAULT_SITE_URL);

    process.env.NEXT_PUBLIC_SITE_URL = "not-a-url";
    expect(getSiteUrl()).toBe(DEFAULT_SITE_URL);

    process.env.NEXT_PUBLIC_SITE_URL = "ftp://open-app-store.web.app";
    expect(getSiteUrl()).toBe(DEFAULT_SITE_URL);
  });

  it("normalizes NEXT_PUBLIC_SITE_URL origin without trailing slash", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://catalog.example.org/some-path/";
    expect(getSiteUrl()).toBe("https://catalog.example.org");
    expect(toAbsoluteUrl("browse")).toBe("https://catalog.example.org/browse");
  });

  it("filters out SVG URLs from raster social preview candidates", () => {
    expect(isRasterImageUrl("/catalog/screen-editorial.svg")).toBe(false);
    expect(isRasterImageUrl("https://example.com/logo.SVG?v=2")).toBe(false);
    expect(isRasterImageUrl("data:image/svg+xml;utf8,<svg></svg>")).toBe(false);
    expect(isRasterImageUrl("/icons/icon-512.png")).toBe(true);
    expect(isRasterImageUrl("https://cdn.example.com/preview.webp")).toBe(true);
  });
});

describe("Issue #15: robots.ts and sitemap.ts", () => {
  it("exposes robots directives for search and AI crawlers with sitemap URL", () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://open-app-store.web.app";
    const result = robots();

    expect(result.sitemap).toBe("https://open-app-store.web.app/sitemap.xml");
    const rules = Array.isArray(result.rules) ? result.rules : [result.rules];
    const agents = rules.map((rule) => rule.userAgent);

    for (const expectedAgent of [
      "*",
      "Googlebot",
      "Bingbot",
      "OAI-SearchBot",
      "GPTBot",
      "ChatGPT-User",
      "ClaudeBot",
      "PerplexityBot",
      "Applebot",
    ]) {
      expect(agents).toContain(expectedAgent);
    }

    for (const rule of rules) {
      expect(rule.allow).toBe("/");
      expect(rule.disallow).toEqual([
        "/admin",
        "/developer",
        "/auth",
        "/lists",
        "/api/",
      ]);
    }
  });

  it("safely parses Firestore timestamps, Dates, ISO strings, and epoch 0", () => {
    expect(parseLastModified("2026-12-01T12:00:00.000Z")?.toISOString()).toBe(
      "2026-12-01T12:00:00.000Z",
    );
    expect(
      parseLastModified(new Date("2026-12-02T00:00:00.000Z"))?.toISOString(),
    ).toBe("2026-12-02T00:00:00.000Z");
    expect(
      parseLastModified({ seconds: 1700000000, nanoseconds: 0 })?.getTime(),
    ).toBe(1700000000 * 1000);
    expect(
      parseLastModified({
        seconds: 0,
        nanoseconds: 0,
        toDate: () => new Date("2026-12-03T00:00:00.000Z"),
      })?.toISOString(),
    ).toBe("2026-12-03T00:00:00.000Z");
    expect(parseLastModified(new Date(0))).toBeUndefined();
    expect(parseLastModified("invalid-date")).toBeUndefined();
  });

  it("generates sitemap entries for all public routes and approved apps", async () => {
    process.env.NEXT_PUBLIC_SITE_URL = "https://open-app-store.web.app";
    const entries = await sitemap();
    const urls = entries.map((entry) => entry.url);

    expect(urls).toContain("https://open-app-store.web.app/");
    expect(urls).toContain("https://open-app-store.web.app/browse");
    expect(urls).toContain("https://open-app-store.web.app/privacy");
    expect(urls).toContain("https://open-app-store.web.app/terms");
    expect(urls).toContain("https://open-app-store.web.app/ip-policy");
    expect(urls).toContain(
      "https://open-app-store.web.app/apps/atelier-notes",
    );
  });
});

describe("Issue #16: metadataBase, canonical URLs, raster OG fallback, and noindex", () => {
  it("configures metadataBase and default OG/Twitter metadata in root layout", () => {
    expect(rootMetadata.metadataBase?.toString()).toBe(
      "https://open-app-store.web.app/",
    );
    expect(rootMetadata.openGraph?.siteName).toBe("Open App Store");
    expect(rootMetadata.twitter).toBeDefined();
  });

  it("sets canonical alternates on all public pages", async () => {
    const browseMetadata = await generateBrowseMetadata({
      searchParams: Promise.resolve({}),
    });
    expect(homeMetadata.alternates?.canonical).toBe("/");
    expect(browseMetadata.alternates?.canonical).toBe("/browse");
    expect(privacyMetadata.alternates?.canonical).toBe("/privacy");
    expect(termsMetadata.alternates?.canonical).toBe("/terms");
    expect(ipPolicyMetadata.alternates?.canonical).toBe("/ip-policy");
  });

  it("resolves canonical and raster OG fallback when app screenshots are SVGs", () => {
    const sampleApp = toPublicApp(SAMPLE_CATALOG_APPS[0]!);
    const meta = buildAppDetailMetadata(sampleApp);

    expect(meta.alternates?.canonical).toBe(`/apps/${sampleApp.slug}`);
    expect(meta.openGraph?.url).toBe(`/apps/${sampleApp.slug}`);
    const images = Array.isArray(meta.openGraph?.images)
      ? meta.openGraph.images
      : [];
    expect(images[0]).toMatchObject({
      url: "/opengraph-image",
      width: 1200,
      height: 630,
    });
  });

  it("uses raster screenshot when available instead of fallback", () => {
    const sampleApp = toPublicApp({
      ...SAMPLE_CATALOG_APPS[0]!,
      screenshots: ["https://cdn.example.com/screenshot.png"],
    });
    const meta = buildAppDetailMetadata(sampleApp);
    const images = Array.isArray(meta.openGraph?.images)
      ? meta.openGraph.images
      : [];
    expect(images[0]).toMatchObject({
      url: "https://cdn.example.com/screenshot.png",
    });
  });

  it("sets noindex, nofollow on private and utility routes", () => {
    for (const meta of [
      adminMetadata,
      developerMetadata,
      developerSubmitMetadata,
      listsMetadata,
      authLayoutMetadata,
    ]) {
      expect(meta.robots).toEqual({ index: false, follow: false });
    }
  });
});

describe("Issue #17: Schema.org JSON-LD structured data", () => {
  it("escapes < and </script> sequences to prevent XSS", () => {
    const serialized = serializeJsonLd({
      name: '</script><script>alert("xss")</script>',
    });
    expect(serialized).not.toContain("<");
    expect(serialized).toContain("\\u003c/script\\u003e");
  });

  it("builds WebSite SearchAction and Organization JSON-LD for home", () => {
    const [website, org] = buildHomeJsonLd("https://open-app-store.web.app");

    expect(website["@type"]).toBe("WebSite");
    expect(website.potentialAction.target.urlTemplate).toBe(
      "https://open-app-store.web.app/browse?q={search_term_string}",
    );
    expect(org["@type"]).toBe("Organization");
    expect(org.name).toBe("H&S Systembydesign AB");
    expect(org.alternateName).toBe("Open App Store");
  });

  it("builds WebApplication/SoftwareApplication and BreadcrumbList JSON-LD for app pages", () => {
    const pwaApp = toPublicApp(SAMPLE_CATALOG_APPS[0]!);
    const [appSchema, breadcrumb] = buildAppJsonLd(
      pwaApp,
      "https://open-app-store.web.app",
    );

    expect(appSchema["@type"]).toBe("WebApplication");
    expect(appSchema.url).toBe(
      `https://open-app-store.web.app/apps/${pwaApp.slug}`,
    );
    expect(appSchema.aggregateRating).toMatchObject({
      "@type": "AggregateRating",
      ratingCount: pwaApp.ratingCount,
    });
    expect(appSchema.codeRepository).toBe(pwaApp.repoUrl);

    expect(breadcrumb["@type"]).toBe("BreadcrumbList");
    expect(breadcrumb.itemListElement).toHaveLength(4);

    const unratedNativeApp = toPublicApp({
      ...SAMPLE_CATALOG_APPS[0]!,
      platforms: { linux: { url: "https://example.org/linux" } },
      ratingCount: 0,
      ratingAvg: 0,
      isOpenSource: false,
      repoUrl: null,
    });
    const [nativeSchema] = buildAppJsonLd(
      unratedNativeApp,
      "https://open-app-store.web.app",
    );
    expect(nativeSchema["@type"]).toBe("SoftwareApplication");
    expect(nativeSchema.aggregateRating).toBeUndefined();
    expect(nativeSchema.codeRepository).toBeUndefined();
  });
});

describe("Issue #18: llms.txt and llms-full.txt routes", () => {
  it("serves concise Markdown overview at /llms.txt", async () => {
    const response = await getLlmsTxt();
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "text/plain; charset=utf-8",
    );
    expect(body).toContain("# Open App Store");
    expect(body).toContain("## Categories");
    expect(body).toContain("## Submission & Verification Model");
    expect(body).toContain("https://open-app-store.web.app/llms-full.txt");
  });

  it("serves approved catalog entries at /llms-full.txt", async () => {
    const response = await getLlmsFullTxt();
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe(
      "text/plain; charset=utf-8",
    );
    expect(body).toContain("# Open App Store — Full Approved Catalog");
    expect(body).toContain("## Atelier Notes");
    expect(body).toContain("https://open-app-store.web.app/apps/atelier-notes");
  });
});

describe("Issue #19: SSR metadata for /browse filtered views", () => {
  it("produces category-specific title, description, and canonical URL", async () => {
    const meta = await generateBrowseMetadata({
      searchParams: Promise.resolve({ category: "developer-tools" }),
    });

    expect(meta.title).toBe("Browse Developer Tools Apps");
    expect(meta.description).toContain("Developer Tools");
    expect(meta.alternates?.canonical).toBe("/browse?category=developer-tools");
  });

  it("produces platform-specific metadata and canonical URL", async () => {
    const meta = await generateBrowseMetadata({
      searchParams: Promise.resolve({ platform: "pwa" }),
    });

    expect(meta.title).toBe("Browse PWA Apps");
    expect(meta.description).toContain("Progressive Web App");
    expect(meta.alternates?.canonical).toBe("/browse?platform=pwa");
  });

  it("strips search query and non-default sort from canonical URL", () => {
    const filters = parseAppFilterParams({
      category: "writing",
      q: "markdown",
      sort: "newest",
    });
    const meta = buildBrowseMetadata(filters);

    expect(meta.title).toContain('Search "markdown"');
    expect(meta.title).toContain("Writing");
    expect(meta.alternates?.canonical).toBe("/browse?category=writing");

    const queryOnlyMeta = buildBrowseMetadata(
      parseAppFilterParams({ q: "notes" }),
    );
    expect(queryOnlyMeta.alternates?.canonical).toBe("/browse");
  });
});
