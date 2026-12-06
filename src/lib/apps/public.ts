import type { AppRecord, PublicApp } from "@/types";

/**
 * The only app shape sent to anonymous visitors. Fields are listed one by one so
 * a new internal field stays private until it is deliberately added here.
 */
export function toPublicApp(app: AppRecord): PublicApp {
  return {
    id: app.id,
    slug: app.slug,
    name: app.name,
    tagline: app.tagline,
    description: app.description,
    iconUrl: app.iconUrl,
    screenshots: app.screenshots,
    platforms: app.platforms,
    websiteUrl: app.websiteUrl,
    category: app.category,
    pricing: app.pricing,
    languages: app.languages,
    isOpenSource: app.isOpenSource,
    repoUrl: app.repoUrl,
    license: app.license,
    themeColor: app.themeColor,
    status: app.status,
    featured: app.featured,
    ratingAvg: app.ratingAvg,
    ratingCount: app.ratingCount,
    ...(app.fdroid
      ? {
          fdroid: {
            sourceUrl: app.fdroid.sourceUrl,
            developer: app.fdroid.developer,
            categories: app.fdroid.categories,
            rightsEvidence: app.fdroid.rightsEvidence,
          },
        }
      : {}),
    ownerVerifiedAt: app.ownerVerifiedAt ?? null,
    ownerVerifiedDomain: app.ownerVerifiedDomain ?? null,
    ownerVerificationMethod: app.ownerVerificationMethod ?? null,
    createdAt: app.createdAt,
    updatedAt: app.updatedAt,
  };
}
