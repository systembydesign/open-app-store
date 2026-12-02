import { describe, expect, it } from "vitest";
import {
  assertSafeResolvedUrl,
  generateSlug,
  isPrivateOrReservedIp,
  mapSuggestedCategory,
  normalizeHexColor,
  parsePwaMetadata,
  PwaParserError,
  validateTargetUrl,
  type DnsLookupFn,
  type FetchFn,
} from "@/lib/pwa-parser";
import { validateImageFile } from "@/lib/developer/uploads";

const PUBLIC_DNS: DnsLookupFn = async () => [
  { address: "93.184.216.34", family: 4 },
];

function makeMockFetch(
  routes: Record<string, { status?: number; headers?: Record<string, string>; body: string }>,
): FetchFn {
  return async (input) => {
    const url = typeof input === "string" ? input : input.toString();
    const match = routes[url];
    if (!match) {
      return new Response("Not Found", { status: 404 });
    }
    return new Response(match.body, {
      status: match.status ?? 200,
      headers: match.headers ?? { "content-type": "text/html; charset=utf-8" },
    });
  };
}

describe("PWA Metadata Parser", () => {
  describe("manifest parsing and relative URL resolution", () => {
    it("extracts manifest metadata and resolves relative icons and screenshots against the manifest URL", async () => {
      const html = `<!doctype html>
        <html>
          <head>
            <title>Atelier Fallback Title</title>
            <meta name="description" content="HTML fallback description." />
            <meta name="theme-color" content="#ffffff" />
            <link rel="manifest" href="/static/site.webmanifest" />
            <link rel="apple-touch-icon" sizes="180x180" href="/apple-icon.png" />
            <script>navigator.serviceWorker.register('/sw.js');</script>
          </head>
          <body></body>
        </html>`;

      const manifest = JSON.stringify({
        name: "Atelier Notes",
        short_name: "Atelier",
        description:
          "Offline-first markdown notebook for calm, focused writing. Syncs across devices.",
        display: "standalone",
        theme_color: "#141413",
        categories: ["Writing", "Productivity"],
        icons: [
          { src: "../icons/icon-72.png", sizes: "72x72", type: "image/png" },
          {
            src: "../icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
          {
            src: "../icons/icon-mono.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "monochrome",
          },
          { src: "data:image/png;base64,AAAA", sizes: "1024x1024" },
        ],
        screenshots: [
          { src: "../shots/editor.webp", sizes: "1280x800" },
          { src: "https://cdn.atelier.example/shots/dark.png", sizes: "1280x800" },
        ],
      });

      const result = await parsePwaMetadata("https://atelier.example/", {
        lookupFn: PUBLIC_DNS,
        fetchFn: makeMockFetch({
          "https://atelier.example/": { body: html },
          "https://atelier.example/static/site.webmanifest": {
            body: manifest,
            headers: { "content-type": "application/manifest+json" },
          },
        }),
      });

      expect(result.canonicalUrl).toBe("https://atelier.example/");
      expect(result.manifestUrl).toBe(
        "https://atelier.example/static/site.webmanifest",
      );
      expect(result.name).toBe("Atelier Notes");
      expect(result.suggestedSlug).toBe("atelier");
      expect(result.tagline).toBe(
        "Offline-first markdown notebook for calm, focused writing. Syncs across devices.",
      );
      expect(result.iconUrl).toBe("https://atelier.example/icons/icon-512.png");
      expect(result.screenshots).toEqual([
        "https://atelier.example/shots/editor.webp",
        "https://cdn.atelier.example/shots/dark.png",
      ]);
      expect(result.themeColor).toBe("#141413");
      expect(result.suggestedCategory).toBe("writing");
      expect(result.offlineCapable).toBe(true);
      expect(result.warnings).toEqual([]);
    });
  });

  describe("Open Graph and HTML fallback", () => {
    it("falls back cleanly to Open Graph and HTML meta tags when no manifest link exists", async () => {
      const html = `<!doctype html>
        <html>
          <head>
            <title>Canvas Studio &amp; Vector Craft</title>
            <link rel="canonical" href="https://canvas.example/app" />
            <meta property="og:site_name" content="Canvas Studio" />
            <meta property="og:description" content="Minimalist vector design canvas in your browser." />
            <meta property="og:image" content="/og-preview.png" />
            <meta name="theme-color" content="#2563EB" />
            <link rel="apple-touch-icon" sizes="192x192" href="/touch-icon.png" />
            <link rel="icon" href="/favicon.ico" />
          </head>
        </html>`;

      const result = await parsePwaMetadata("https://canvas.example/", {
        lookupFn: PUBLIC_DNS,
        fetchFn: makeMockFetch({
          "https://canvas.example/": { body: html },
        }),
      });

      expect(result.canonicalUrl).toBe("https://canvas.example/app");
      expect(result.manifestUrl).toBeNull();
      expect(result.name).toBe("Canvas Studio");
      expect(result.suggestedSlug).toBe("canvas-studio");
      expect(result.description).toBe(
        "Minimalist vector design canvas in your browser.",
      );
      expect(result.iconUrl).toBe("https://canvas.example/touch-icon.png");
      expect(result.screenshots).toEqual([
        "https://canvas.example/og-preview.png",
      ]);
      expect(result.themeColor).toBe("#2563eb");
      expect(result.suggestedCategory).toBe("design");
      expect(result.warnings.length).toBeGreaterThan(0);
    });

    it("falls back with a warning when manifest JSON is malformed", async () => {
      const html = `<!doctype html>
        <html>
          <head>
            <title>Pocket Budget</title>
            <meta name="description" content="Simple personal finance tracker." />
            <link rel="manifest" href="/manifest.json" />
          </head>
        </html>`;

      const result = await parsePwaMetadata("https://budget.example/", {
        lookupFn: PUBLIC_DNS,
        fetchFn: makeMockFetch({
          "https://budget.example/": { body: html },
          "https://budget.example/manifest.json": {
            body: "{not valid json",
            headers: { "content-type": "application/json" },
          },
        }),
      });

      expect(result.name).toBe("Pocket Budget");
      expect(result.suggestedCategory).toBe("finance");
      expect(result.warnings.some((w) => w.includes("valid JSON"))).toBe(true);
    });
  });

  describe("category mapping, theme color, and slug generation", () => {
    it("maps manifest categories and fallback text into APP_CATEGORIES", () => {
      expect(mapSuggestedCategory(["Developer Tools"])).toBe("developer-tools");
      expect(mapSuggestedCategory(["music", "entertainment"])).toBe("media");
      expect(mapSuggestedCategory(["games"])).toBe("games");
      expect(mapSuggestedCategory(undefined, "A fast terminal git client")).toBe(
        "developer-tools",
      );
      expect(mapSuggestedCategory(undefined, "Completely unrelated xyz")).toBe(
        "other",
      );
    });

    it("normalizes hex and rgb theme colors", () => {
      expect(normalizeHexColor("#ABCDEF")).toBe("#abcdef");
      expect(normalizeHexColor("#FFF")).toBe("#fff");
      expect(normalizeHexColor("#112233ff")).toBe("#112233");
      expect(normalizeHexColor("rgb(20, 20, 19)")).toBe("#141413");
      expect(normalizeHexColor("rebeccapurple")).toBeNull();
    });

    it("generates valid lowercase kebab-case slugs", () => {
      expect(generateSlug("Atelier Notes — Pro!")).toBe("atelier-notes-pro");
      expect(generateSlug("Café & Co.")).toBe("cafe-co");
      expect(generateSlug("!", "https://www.squoosh.app/")).toBe("squoosh-app");
    });
  });

  describe("SSRF guard and URL validation", () => {
    it("rejects non-http(s) schemes and malformed URLs", () => {
      for (const bad of [
        "",
        "not-a-url",
        "file:///etc/passwd",
        "ftp://example.com/manifest.json",
        "javascript:alert(1)",
        "https://user:pass@example.com/",
      ]) {
        expect(() => validateTargetUrl(bad)).toThrow(PwaParserError);
      }
    });

    it("blocks localhost, loopback, private IPv4, cloud metadata, and private IPv6 literals", () => {
      const blockedUrls = [
        "http://localhost:3000",
        "http://sub.localhost/app",
        "http://printer.local/",
        "http://metadata.google.internal/computeMetadata/v1/",
        "http://127.0.0.1/",
        "http://127.0.0.42:8080/",
        "http://10.0.0.5/",
        "http://172.16.0.1/",
        "http://192.168.1.1/",
        "http://169.254.169.254/latest/meta-data/",
        "http://0.0.0.0/",
        "http://[::1]/",
        "http://[fc00::1]/",
        "http://[fe80::1]/",
        "http://[::ffff:127.0.0.1]/",
        "http://[::ffff:169.254.169.254]/",
      ];

      for (const url of blockedUrls) {
        expect(() => validateTargetUrl(url)).toThrowError(
          expect.objectContaining({ code: "SSRF_BLOCKED" }),
        );
      }
    });

    it("detects private vs public IPs accurately", () => {
      expect(isPrivateOrReservedIp("8.8.8.8")).toBe(false);
      expect(isPrivateOrReservedIp("93.184.216.34")).toBe(false);
      expect(isPrivateOrReservedIp("2606:2800:220:1:248:1893:25c8:1946")).toBe(
        false,
      );
      expect(isPrivateOrReservedIp("100.64.0.1")).toBe(true);
      expect(isPrivateOrReservedIp("127.0.0.1")).toBe(true);
      expect(isPrivateOrReservedIp("::1")).toBe(true);
      expect(isPrivateOrReservedIp("::ffff:10.0.0.1")).toBe(true);
    });

    it("blocks domains whose DNS resolves to a private/metadata IP", async () => {
      const rebindingLookup: DnsLookupFn = async () => [
        { address: "169.254.169.254", family: 4 },
      ];

      await expect(
        assertSafeResolvedUrl("https://rebind.example/", rebindingLookup),
      ).rejects.toMatchObject({ code: "SSRF_BLOCKED" });
    });

    it("blocks redirects to private or localhost targets", async () => {
      await expect(
        parsePwaMetadata("https://public.example/", {
          lookupFn: PUBLIC_DNS,
          fetchFn: makeMockFetch({
            "https://public.example/": {
              status: 302,
              headers: { location: "http://127.0.0.1:8080/admin" },
              body: "",
            },
          }),
        }),
      ).rejects.toMatchObject({ code: "SSRF_BLOCKED" });
    });
  });

  describe("unreachable URLs, redirects, and size limits", () => {
    it("throws HTTP_ERROR on non-2xx responses", async () => {
      await expect(
        parsePwaMetadata("https://missing.example/", {
          lookupFn: PUBLIC_DNS,
          fetchFn: makeMockFetch({}),
        }),
      ).rejects.toMatchObject({ code: "HTTP_ERROR", statusCode: 404 });
    });

    it("enforces max redirects limit", async () => {
      await expect(
        parsePwaMetadata("https://loop.example/1", {
          lookupFn: PUBLIC_DNS,
          maxRedirects: 2,
          fetchFn: makeMockFetch({
            "https://loop.example/1": {
              status: 302,
              headers: { location: "https://loop.example/2" },
              body: "",
            },
            "https://loop.example/2": {
              status: 302,
              headers: { location: "https://loop.example/3" },
              body: "",
            },
            "https://loop.example/3": {
              status: 302,
              headers: { location: "https://loop.example/4" },
              body: "",
            },
          }),
        }),
      ).rejects.toMatchObject({ code: "TOO_MANY_REDIRECTS" });
    });

    it("enforces response byte limits", async () => {
      await expect(
        parsePwaMetadata("https://huge.example/", {
          lookupFn: PUBLIC_DNS,
          maxHtmlBytes: 128,
          fetchFn: makeMockFetch({
            "https://huge.example/": {
              body: "x".repeat(512),
            },
          }),
        }),
      ).rejects.toMatchObject({ code: "TOO_LARGE" });
    });
  });

  describe("developer image upload validation", () => {
    it("allows safe raster formats up to 5 MB and rejects SVG or oversized files", () => {
      expect(
        validateImageFile({ type: "image/png", size: 1024, name: "icon.png" }),
      ).toEqual({ valid: true });
      expect(
        validateImageFile({
          type: "image/webp",
          size: 2048,
          name: "shot.webp",
        }),
      ).toEqual({ valid: true });

      expect(
        validateImageFile({
          type: "image/svg+xml",
          size: 512,
          name: "icon.svg",
        }).valid,
      ).toBe(false);

      expect(
        validateImageFile({
          type: "image/png",
          size: 5 * 1024 * 1024 + 1,
          name: "huge.png",
        }).valid,
      ).toBe(false);
    });
  });
});
