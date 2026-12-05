import { describe, expect, it } from "vitest";
import {
  checkPwaApp,
  DEFAULT_MAX_HTML_BYTES,
  extractHtmlMetadata,
  parsePwaMetadata,
  selectBestIconUrl,
  type DnsLookupFn,
  type FetchFn,
} from "@/lib/pwa-parser";

const PUBLIC_DNS: DnsLookupFn = async () => [{ address: "93.184.216.34", family: 4 }];
const SIZE = DEFAULT_MAX_HTML_BYTES;
// Generous for slow CI runners; quadratic scanning takes many seconds at this size.
const BUDGET_MS = 1_500;

const fill = (unit: string) => unit.repeat(Math.ceil(SIZE / unit.length)).slice(0, SIZE);

function timed<T>(run: () => T): { value: T; ms: number } {
  const start = performance.now();
  const value = run();
  return { value, ms: performance.now() - start };
}

const serve = (body: string): FetchFn => async () =>
  new Response(body, { headers: { "content-type": "text/html" } });

describe("PWA parser performance on unterminated markup", () => {
  const units = [
    "<meta ",
    "<!--",
    "<title>",
    "<link ",
    "<script>",
    "<script ",
    "<style>",
    "<",
    "</",
    "<!",
    '<a b="',
    "<a b ",
  ];

  it.each(units)("extracts metadata from repeated %j within budget", (unit) => {
    const html = fill(unit);
    expect(timed(() => extractHtmlMetadata(html)).ms).toBeLessThan(BUDGET_MS);
  });

  it.each(units)("runs the moderation check on repeated %j within budget", async (unit) => {
    const start = performance.now();
    await checkPwaApp("https://slow.example/", { lookupFn: PUBLIC_DNS, fetchFn: serve(fill(unit)) });
    expect(performance.now() - start).toBeLessThan(BUDGET_MS);
  });

  it("handles oversized icon size lists within budget", () => {
    const icons = [{ src: "/icon.png", sizes: "1".repeat(SIZE) }];
    const run = timed(() => selectBestIconUrl(icons, "https://slow.example/m.json", [], "https://slow.example/"));
    expect(run.ms).toBeLessThan(BUDGET_MS);
  });
});

describe("HTML size limit", () => {
  const oversized = `<!doctype html><title>Big</title>${"a".repeat(SIZE)}`;

  it("rejects pages above the limit", async () => {
    await expect(
      parsePwaMetadata("https://big.example/", { lookupFn: PUBLIC_DNS, fetchFn: serve(oversized) }),
    ).rejects.toMatchObject({ code: "TOO_LARGE" });
  });

  it("tells moderators why an oversized page is blocked", async () => {
    const result = await checkPwaApp("https://big.example/", {
      lookupFn: PUBLIC_DNS,
      fetchFn: serve(oversized),
    });
    expect(result.passed).toBe(false);
    expect(result.checks).toContainEqual(
      expect.objectContaining({ code: "app-page", message: expect.stringContaining("512 KB") }),
    );
  });
});

describe("HTML scanning", () => {
  it("reads tags and attributes while ignoring comments and raw text", () => {
    const meta = extractHtmlMetadata(`<!DOCTYPE html><HTML><head>
      <!-- <meta name="description" content="commented out"> -->
      <script>const s = '<meta name="description" content="in script">';</script>
      <TITLE lang=en>Tom &amp; Jerry</TITLE >
      <META content="Cats > dogs" NAME=description />
      <meta property='og:title' content = 'Spaced'>
      <link href=/manifest.json rel=manifest>
      <link rel="icon" href="/icon.png" sizes="192x192" type="image/png"/>
    </head></html>`);

    expect(meta.title).toBe("Tom & Jerry");
    expect(meta.description).toBe("Cats > dogs");
    expect(meta.ogTitle).toBe("Spaced");
    expect(meta.manifestHref).toBe("/manifest.json");
    expect(meta.icons).toEqual([
      { href: "/icon.png", rel: "icon", sizes: "192x192", type: "image/png" },
    ]);
  });

  it("keeps metadata found before unterminated markup", () => {
    const meta = extractHtmlMetadata('<meta name="description" content="Kept"><!-- open <meta ');
    expect(meta.description).toBe("Kept");
  });
});
