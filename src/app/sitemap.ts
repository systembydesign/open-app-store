import type { MetadataRoute } from "next";
import { getApprovedApps } from "@/lib/apps/queries";
import { getSiteUrl } from "@/lib/seo/site-url";
import type { TimestampValue } from "@/types";

export const revalidate = 3600;

export function parseLastModified(value: TimestampValue | undefined): Date | undefined {
  if (!value) {
    return undefined;
  }

  let parsed: Date | null = null;

  if (value instanceof Date) {
    parsed = value;
  } else if (typeof value === "string") {
    parsed = new Date(value);
  } else if (typeof value === "object") {
    const candidate = value as { toDate?: () => Date; seconds?: number };
    if (typeof candidate.toDate === "function") {
      parsed = candidate.toDate();
    } else if (typeof candidate.seconds === "number") {
      parsed = new Date(candidate.seconds * 1000);
    }
  }

  if (!parsed || Number.isNaN(parsed.getTime()) || parsed.getTime() <= 0) {
    return undefined;
  }

  return parsed;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();

  const staticRoutes: MetadataRoute.Sitemap = [
    {
      url: `${siteUrl}/`,
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${siteUrl}/browse`,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${siteUrl}/privacy`,
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: `${siteUrl}/terms`,
      changeFrequency: "monthly",
      priority: 0.3,
    },
    {
      url: `${siteUrl}/ip-policy`,
      changeFrequency: "monthly",
      priority: 0.3,
    },
  ];

  const apps = await getApprovedApps();
  const appRoutes: MetadataRoute.Sitemap = apps.map((app) => {
    const lastModified = parseLastModified(app.updatedAt);
    return {
      url: `${siteUrl}/apps/${app.slug}`,
      ...(lastModified ? { lastModified } : {}),
      changeFrequency: "weekly",
      priority: 0.8,
    };
  });

  return [...staticRoutes, ...appRoutes];
}
