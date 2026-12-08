import { NextResponse } from "next/server";
import {
  CATEGORY_META,
  getAvailablePlatformKeys,
  PLATFORM_META,
  PRICING_LABELS,
} from "@/lib/apps/metadata";
import { getApprovedApps } from "@/lib/apps/queries";
import { getSiteUrl } from "@/lib/seo/site-url";
import type { PublicApp } from "@/types";

export const revalidate = 3600;

export function formatAppForLlms(
  app: PublicApp,
  siteUrl = getSiteUrl(),
): string {
  const platforms = getAvailablePlatformKeys(app)
    .map((key) => PLATFORM_META[key].shortLabel)
    .join(", ");
  const category = CATEGORY_META[app.category].label;
  const pricing = PRICING_LABELS[app.pricing];
  const license = app.isOpenSource
    ? (app.license ?? "Open Source")
    : "Proprietary";

  const lines = [
    `## ${app.name}`,
    "",
    `- **Slug**: \`${app.slug}\``,
    `- **URL**: ${siteUrl}/apps/${app.slug}`,
    `- **Tagline**: ${app.tagline}`,
    `- **Category**: ${category}`,
    `- **Platforms**: ${platforms || "None listed"}`,
    `- **Pricing**: ${pricing}`,
    `- **License**: ${license}`,
  ];

  if (app.websiteUrl) {
    lines.push(`- **Website**: ${app.websiteUrl}`);
  }
  if (app.isOpenSource && app.repoUrl) {
    lines.push(`- **Repository**: ${app.repoUrl}`);
  }

  return lines.join("\n");
}

export function buildLlmsFullTxt(
  apps: PublicApp[],
  siteUrl = getSiteUrl(),
): string {
  const header = [
    "# Open App Store — Full Approved Catalog",
    "",
    `Canonical catalog index (${apps.length} approved ${apps.length === 1 ? "app" : "apps"}).`,
    `Browse interactively at ${siteUrl}/browse.`,
    "",
  ].join("\n");

  if (apps.length === 0) {
    return `${header}No approved apps are currently published.\n`;
  }

  const sections = apps.map((app) => formatAppForLlms(app, siteUrl));
  return `${header}${sections.join("\n\n")}\n`;
}

export async function GET() {
  const apps = await getApprovedApps();
  const body = buildLlmsFullTxt(apps);

  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
