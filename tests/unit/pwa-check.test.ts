import { describe, expect, it } from "vitest";
import { checkPwaApp, type DnsLookupFn, type FetchFn } from "@/lib/pwa-parser";

const dns: DnsLookupFn = async () => [{ address: "93.184.216.34", family: 4 }];
const icon = new Uint8Array(24);
icon.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
icon.set([0x49, 0x48, 0x44, 0x52], 12);
icon[19] = 192;
icon[23] = 192;
const manifest = JSON.stringify({
  name: "Useful App",
  start_url: "/app",
  display: "standalone",
  icons: [{ src: "/icon.png", sizes: "192x192", type: "image/png" }],
});
const html = '<!doctype html><html><head><title>Useful App</title><link rel="manifest" href="/manifest.webmanifest"><script>navigator.serviceWorker.register("/sw.js")</script></head><body><main>A useful application interface for managing your personal tasks every day.</main></body></html>';

function routes(overrides: Record<string, Response> = {}): FetchFn {
  return async (input) => {
    const url = String(input);
    if (overrides[url]) return overrides[url]!;
    if (url === "https://app.example/") return new Response(html, { headers: { "content-type": "text/html" } });
    if (url === "https://app.example/manifest.webmanifest") return new Response(manifest, { headers: { "content-type": "application/manifest+json" } });
    if (url === "https://app.example/icon.png") return new Response(icon, { headers: { "content-type": "image/png" } });
    return new Response("missing", { status: 404 });
  };
}

describe("PWA readiness checks", () => {
  it("passes a reachable app with a valid manifest, same-origin start URL, display mode, icon, and service worker hint", async () => {
    const result = await checkPwaApp("https://app.example/", { fetchFn: routes(), lookupFn: dns });
    expect(result.passed).toBe(true);
    expect(result.checks.filter((check) => check.status === "block")).toEqual([]);
    expect(result.checks.find((check) => check.code === "icon")?.status).toBe("pass");
  });

  it("blocks an obvious placeholder with an actionable explanation", async () => {
    const placeholder = '<html><head><title>Coming soon</title><link rel="manifest" href="/manifest.webmanifest"></head><body>Coming soon</body></html>';
    const result = await checkPwaApp("https://app.example/", { fetchFn: routes({ "https://app.example/": new Response(placeholder, { headers: { "content-type": "text/html" } }) }), lookupFn: dns });
    expect(result.passed).toBe(false);
    const appPageCheck = result.checks.find((check) => check.code === "app-page");
    expect(appPageCheck?.status).toBe("block");
    expect(appPageCheck?.message).toContain("Publish usable app content");

    const emptyStub = '<html><head><title>App</title><link rel="manifest" href="/manifest.webmanifest"></head><body></body></html>';
    const stubResult = await checkPwaApp("https://app.example/", { fetchFn: routes({ "https://app.example/": new Response(emptyStub, { headers: { "content-type": "text/html" } }) }), lookupFn: dns });
    expect(stubResult.passed).toBe(false);
    expect(stubResult.checks.find((check) => check.code === "app-page")?.status).toBe("block");
  });

  it("allows localized SPA and compact-script pages and keeps service-worker warnings distinct", async () => {
    const swedishSpa = '<!doctype html><html lang="sv"><head><title>Qvitta</title><meta name="description" content="Spara och hantera kvitton enkelt."><link rel="manifest" href="/manifest.webmanifest"><script type="module" src="/app.js"></script></head><body><div id="root"></div></body></html>';
    const spaResult = await checkPwaApp("https://app.example/", { fetchFn: routes({ "https://app.example/": new Response(swedishSpa, { headers: { "content-type": "text/html" } }) }), lookupFn: dns });
    expect(spaResult.passed).toBe(true);
    expect(spaResult.checks.find((check) => check.code === "app-page")?.status).toBe("pass");
    expect(spaResult.checks.find((check) => check.code === "service-worker")?.status).toBe("warning");

    const japaneseSsr = '<!doctype html><html lang="ja"><head><title>メモ</title><link rel="manifest" href="/manifest.webmanifest"></head><body><main>毎日のタスクを管理するアプリ</main></body></html>';
    const jaResult = await checkPwaApp("https://app.example/", { fetchFn: routes({ "https://app.example/": new Response(japaneseSsr, { headers: { "content-type": "text/html" } }) }), lookupFn: dns });
    expect(jaResult.passed).toBe(true);
    expect(jaResult.checks.find((check) => check.code === "app-page")?.status).toBe("pass");
  });

  it("blocks malformed JSON, HTML masquerading as a manifest, and broken icons", async () => {
    const malformed = await checkPwaApp("https://app.example/", { fetchFn: routes({ "https://app.example/manifest.webmanifest": new Response("{broken", { headers: { "content-type": "application/json" } }) }), lookupFn: dns });
    expect(malformed.checks.find((check) => check.code === "manifest")?.status).toBe("block");
    const htmlManifest = await checkPwaApp("https://app.example/", { fetchFn: routes({ "https://app.example/manifest.webmanifest": new Response("<html>not a manifest</html>", { headers: { "content-type": "text/html" } }) }), lookupFn: dns });
    expect(htmlManifest.checks.find((check) => check.code === "manifest")?.status).toBe("block");
    const missingStart = await checkPwaApp("https://app.example/", { fetchFn: routes({ "https://app.example/manifest.webmanifest": new Response(JSON.stringify({ name: "Useful App", display: "standalone", icons: [{ src: "/icon.png", sizes: "192x192", type: "image/png" }] }), { headers: { "content-type": "application/manifest+json" } }) }), lookupFn: dns });
    expect(missingStart.checks.find((check) => check.code === "start-url")?.status).toBe("block");
    const brokenIcon = await checkPwaApp("https://app.example/", { fetchFn: routes({ "https://app.example/icon.png": new Response("not an image", { headers: { "content-type": "image/png" } }) }), lookupFn: dns });
    expect(brokenIcon.checks.find((check) => check.code === "icon")?.status).toBe("block");
  });

  it("rejects plausible page, manifest, and icon bodies returned with 404 status", async () => {
    const missingPage = await checkPwaApp("https://app.example/", { fetchFn: routes({ "https://app.example/": new Response(html, { status: 404, headers: { "content-type": "text/html" } }) }), lookupFn: dns });
    expect(missingPage.passed).toBe(false);
    expect(missingPage.checks.find((check) => check.code === "reachable")?.status).toBe("block");

    const missingManifest = await checkPwaApp("https://app.example/", { fetchFn: routes({ "https://app.example/manifest.webmanifest": new Response(manifest, { status: 404, headers: { "content-type": "application/manifest+json" } }) }), lookupFn: dns });
    expect(missingManifest.passed).toBe(false);
    expect(missingManifest.checks.find((check) => check.code === "manifest")?.status).toBe("block");

    const missingIcon = await checkPwaApp("https://app.example/", { fetchFn: routes({ "https://app.example/icon.png": new Response(icon, { status: 404, headers: { "content-type": "image/png" } }) }), lookupFn: dns });
    expect(missingIcon.passed).toBe(false);
    expect(missingIcon.checks.find((check) => check.code === "icon")?.status).toBe("block");
  });

  it("blocks timeouts and redirects to a private network", async () => {
    const timeoutFetch: FetchFn = async () => { throw new DOMException("request aborted", "AbortError"); };
    const timeout = await checkPwaApp("https://app.example/", { fetchFn: timeoutFetch, lookupFn: dns });
    expect(timeout.checks.find((check) => check.code === "timeout")?.status).toBe("block");
    const redirectFetch: FetchFn = async () => new Response(null, { status: 302, headers: { location: "http://127.0.0.1/admin" } });
    const redirect = await checkPwaApp("https://app.example/", { fetchFn: redirectFetch, lookupFn: dns });
    expect(redirect.passed).toBe(false);
    expect(redirect.checks.some((check) => check.message.includes("127.0.0.1"))).toBe(false);
  });

  it("blocks an app page redirect to a different public origin before fetching that destination", async () => {
    const requested: string[] = [];
    const redirectFetch: FetchFn = async (input) => {
      requested.push(String(input));
      return new Response(null, { status: 302, headers: { location: "https://other.example/" } });
    };
    const result = await checkPwaApp("https://app.example/", { fetchFn: redirectFetch, lookupFn: dns });
    expect(result.passed).toBe(false);
    expect(result.checks.find((check) => check.code === "app-origin")?.status).toBe("block");
    expect(requested).toEqual(["https://app.example/"]);
  });

  it("rejects insecure, localhost, and private IP targets", async () => {
    for (const url of ["http://app.example/", "https://localhost/", "https://192.168.1.10/"]) {
      const result = await checkPwaApp(url, { fetchFn: routes(), lookupFn: dns });
      expect(result.passed).toBe(false);
    }
  });

  it("caps sequential icon checks and total icon time budget on large manifests", async () => {
    const manyIcons = Array.from({ length: 30 }, (_, i) => ({
      src: `/icon-${i}.png`,
      sizes: "192x192",
      type: "image/png",
    }));
    const requestedIcons: string[] = [];
    const fetchMany: FetchFn = async (input) => {
      const url = String(input);
      if (url === "https://app.example/manifest.webmanifest") {
        return new Response(
          JSON.stringify({ name: "Useful App", start_url: "/app", display: "standalone", icons: manyIcons }),
          { headers: { "content-type": "application/manifest+json" } },
        );
      }
      if (url.startsWith("https://app.example/icon-")) requestedIcons.push(url);
      return routes()(input);
    };

    const result = await checkPwaApp("https://app.example/", { fetchFn: fetchMany, lookupFn: dns });
    expect(result.passed).toBe(false);
    expect(requestedIcons.length).toBe(8);

    const slowRequests: string[] = [];
    const slowFetch: FetchFn = async (input, init) => {
      const url = String(input);
      if (url === "https://app.example/manifest.webmanifest") {
        return new Response(
          JSON.stringify({ name: "Useful App", start_url: "/app", display: "standalone", icons: manyIcons }),
          { headers: { "content-type": "application/manifest+json" } },
        );
      }
      if (url.startsWith("https://app.example/icon-")) {
        slowRequests.push(url);
        return await new Promise<Response>((_, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        });
      }
      return routes()(input);
    };

    const slowResult = await checkPwaApp("https://app.example/", { fetchFn: slowFetch, lookupFn: dns, timeoutMs: 25 });
    expect(slowResult.passed).toBe(false);
    expect(slowRequests.length).toBeLessThanOrEqual(3);
  });
});
