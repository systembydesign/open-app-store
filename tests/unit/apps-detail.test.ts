import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppCard } from "@/components/apps/AppCard";
import { OwnerStatus } from "@/components/apps/OwnerStatus";
import { PlatformActionBar } from "@/components/apps/PlatformActionBar";
import { PwaInstallGuide } from "@/components/apps/PwaInstallGuide";
import { ScreenshotGallery } from "@/components/apps/ScreenshotGallery";
import {
  buildAppDetailMetadata,
  detectPwaInstallPlatform,
  SAMPLE_CATALOG_APPS,
} from "@/lib/apps";
import { getApprovedAppBySlug, getApprovedApps } from "@/lib/apps/queries";

describe("PWA platform detection", () => {
  it("detects iOS Safari on iPhone, iPad, and iPadOS desktop-class UAs", () => {
    expect(
      detectPwaInstallPlatform(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1",
      ),
    ).toBe("ios");

    expect(
      detectPwaInstallPlatform(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15",
        5,
      ),
    ).toBe("ios");
  });

  it("detects Android Chrome", () => {
    expect(
      detectPwaInstallPlatform(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36",
      ),
    ).toBe("android");
  });

  it("falls back to desktop for macOS, Windows, and Linux browsers", () => {
    expect(
      detectPwaInstallPlatform(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36",
        0,
      ),
    ).toBe("desktop");

    expect(
      detectPwaInstallPlatform(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/125.0.0.0",
      ),
    ).toBe("desktop");
  });
});

describe("Public catalog data access and metadata helpers", () => {
  it("returns only approved apps and resolves valid slugs while rejecting unknown ones", async () => {
    const apps = await getApprovedApps();
    expect(apps.length).toBeGreaterThan(0);
    expect(apps.every((app) => app.status === "approved")).toBe(true);

    const found = await getApprovedAppBySlug("atelier-notes");
    expect(found?.slug).toBe("atelier-notes");
    expect(found?.status).toBe("approved");

    const missing = await getApprovedAppBySlug("does-not-exist");
    expect(missing).toBeNull();
  });

  it("builds dynamic Next.js metadata with Open Graph tags for app detail pages", () => {
    const app = SAMPLE_CATALOG_APPS[0];
    if (!app) {
      throw new Error("Expected at least one sample catalog app");
    }
    const metadata = buildAppDetailMetadata(app);

    expect(metadata.title).toBe(app.name);
    expect(metadata.description).toContain(app.tagline);
    expect(metadata.description).toContain("Open Source");
    expect(metadata.openGraph?.title).toBe(`${app.name} · Open App Store`);
    expect(metadata.openGraph?.images).toBeDefined();
  });
});

describe("Storefront component rendering", () => {
  const sampleApp = SAMPLE_CATALOG_APPS[0]!;

  it("renders AppCard with link, badges, platform pills, and rating", () => {
    const html = renderToStaticMarkup(React.createElement(AppCard, { app: sampleApp }));
    expect(html).toContain(`href="/apps/${sampleApp.slug}"`);
    expect(html).toContain(sampleApp.name);
    expect(html).toContain("Open Source");
    expect(html).toContain("MIT");
    expect(html).toContain("PWA");
    expect(html).toContain("4.9 (142)");
  });

  it("renders PlatformActionBar with primary PWA CTA and all platform links", () => {
    const html = renderToStaticMarkup(
      React.createElement(PlatformActionBar, { app: sampleApp }),
    );
    expect(html).toContain("Open Web App");
    expect(html).toContain(sampleApp.platforms.pwa?.url ?? "");
    expect(html).toContain("macOS");
    expect(html).toContain("iOS");
    expect(html).toContain("Offline support listed (not tested)");
    expect(html).not.toContain("Offline ready");
  });

  it("renders PwaInstallGuide with accessible tabs and contextual instructions", () => {
    const pwa = sampleApp.platforms.pwa!;
    const iosHtml = renderToStaticMarkup(
      React.createElement(PwaInstallGuide, {
        appName: sampleApp.name,
        pwa,
        initialPlatform: "ios",
      }),
    );
    expect(iosHtml).toContain('role="tablist"');
    expect(iosHtml).toContain("iOS Safari");
    expect(iosHtml).toContain("Android Chrome");
    expect(iosHtml).toContain("Desktop (Chrome / Edge)");
    expect(iosHtml).toContain("Add to Home Screen");
    expect(iosHtml).toContain("Offline support claimed or inferred from listing data (not tested)");
    expect(iosHtml).not.toContain("Offline ready");

    const androidHtml = renderToStaticMarkup(
      React.createElement(PwaInstallGuide, {
        appName: sampleApp.name,
        pwa,
        initialPlatform: "android",
      }),
    );
    expect(androidHtml).toContain("Install app");
  });

  it("renders ScreenshotGallery when screenshots exist and nothing when empty", () => {
    const withScreens = renderToStaticMarkup(
      React.createElement(ScreenshotGallery, {
        appName: sampleApp.name,
        screenshots: sampleApp.screenshots,
      }),
    );
    expect(withScreens).toContain("Gallery preview");
    expect(withScreens).toContain(sampleApp.screenshots[0]);

    const empty = renderToStaticMarkup(
      React.createElement(ScreenshotGallery, {
        appName: sampleApp.name,
        screenshots: [],
      }),
    );
    expect(empty).toBe("");
  });

  it("renders OwnerStatus distinguishing unverified, DNS proof, and manual admin verification", () => {
    const unverifiedHtml = renderToStaticMarkup(
      React.createElement(OwnerStatus, {
        app: {
          ...sampleApp,
          ownerVerifiedAt: null,
          ownerVerifiedDomain: null,
          ownerVerificationMethod: null,
        },
      }),
    );
    expect(unverifiedHtml).toContain("Owner unverified");

    const dnsHtml = renderToStaticMarkup(
      React.createElement(OwnerStatus, {
        app: {
          ...sampleApp,
          ownerVerifiedAt: "2026-12-03T08:00:00Z",
          ownerVerifiedDomain: "atelier.example.com",
          ownerVerificationMethod: "dns",
          websiteUrl: "https://atelier.example.com",
        },
      }),
    );
    expect(dnsHtml).toContain("Control of atelier.example.com was verified");
    expect(dnsHtml).toContain("Domain control only");

    const manualHtml = renderToStaticMarkup(
      React.createElement(OwnerStatus, {
        app: {
          ...sampleApp,
          ownerVerifiedAt: "2026-12-03T09:00:00Z",
          ownerVerifiedDomain: null,
          ownerVerificationMethod: "manual",
        },
      }),
    );
    expect(manualHtml).toContain("Owner verified (manual review)");
    expect(manualHtml).toContain(
      "Verified manually by a store administrator; not DNS domain proof or legal ownership certification.",
    );
    expect(manualHtml).not.toContain("Domain control only");
  });
});
