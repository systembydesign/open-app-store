import {
  CATEGORY_META,
  getAvailablePlatformKeys,
  PLATFORM_META,
} from "@/lib/apps/metadata";
import type { AppCategory, PublicApp } from "@/types";
import { getSiteUrl, isRasterImageUrl, toAbsoluteUrl } from "./site-url";

const SCHEMA_APPLICATION_CATEGORIES: Record<AppCategory, string> = {
  productivity: "ProductivityApplication",
  "developer-tools": "DeveloperApplication",
  design: "DesignApplication",
  utilities: "UtilitiesApplication",
  communication: "CommunicationApplication",
  media: "MultimediaApplication",
  writing: "ProductivityApplication",
  finance: "FinanceApplication",
  education: "EducationalApplication",
  health: "HealthApplication",
  games: "GameApplication",
  other: "SoftwareApplication",
};

/**
 * Serializes JSON-LD safely for inline `<script type="application/ld+json">`
 * by escaping `<`, `>`, `&`, and Unicode line separators to prevent XSS / script breakout.
 */
export function serializeJsonLd(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

export function buildHomeJsonLd(siteUrl = getSiteUrl()) {
  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Open App Store",
    url: siteUrl,
    description:
      "An open-source editorial app store cataloging Progressive Web Apps and cross-platform software.",
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${siteUrl}/browse?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };

  const organization = {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "H&S Systembydesign AB",
    alternateName: "Open App Store",
    url: siteUrl,
    email: "info@systembydesign.se",
  };

  return [website, organization] as const;
}

export function buildAppJsonLd(app: PublicApp, siteUrl = getSiteUrl()) {
  const appUrl = toAbsoluteUrl(`/apps/${app.slug}`, siteUrl);
  const categoryMeta = CATEGORY_META[app.category];
  const platformKeys = getAvailablePlatformKeys(app);
  const operatingSystem = platformKeys
    .map((key) => PLATFORM_META[key].shortLabel)
    .join(", ");

  const isWebApp = Boolean(app.platforms.pwa || app.platforms.web);
  const previewImage = [app.screenshots[0], app.iconUrl].find(isRasterImageUrl);

  const offer: Record<string, unknown> = {
    "@type": "Offer",
    url: appUrl,
    availability: "https://schema.org/InStock",
  };
  if (app.pricing === "free") {
    offer.price = "0";
    offer.priceCurrency = "USD";
  }

  const application: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": isWebApp ? "WebApplication" : "SoftwareApplication",
    name: app.name,
    description: app.description || app.tagline,
    url: appUrl,
    applicationCategory: SCHEMA_APPLICATION_CATEGORIES[app.category],
    ...(operatingSystem ? { operatingSystem } : {}),
    offers: offer,
    ...(previewImage ? { image: toAbsoluteUrl(previewImage, siteUrl) } : {}),
    ...(app.ratingCount > 0
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(app.ratingAvg.toFixed(2)),
            ratingCount: app.ratingCount,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    ...(app.isOpenSource && app.repoUrl
      ? { codeRepository: app.repoUrl }
      : {}),
    ...(app.isOpenSource && app.license ? { license: app.license } : {}),
  };

  const breadcrumb = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      {
        "@type": "ListItem",
        position: 1,
        name: "Home",
        item: siteUrl,
      },
      {
        "@type": "ListItem",
        position: 2,
        name: "Browse",
        item: toAbsoluteUrl("/browse", siteUrl),
      },
      {
        "@type": "ListItem",
        position: 3,
        name: categoryMeta.label,
        item: toAbsoluteUrl(`/browse?category=${app.category}`, siteUrl),
      },
      {
        "@type": "ListItem",
        position: 4,
        name: app.name,
        item: appUrl,
      },
    ],
  };

  return [application, breadcrumb] as const;
}
