import { normalizePlatforms, normalizeScreenshots } from "@/lib/apps/content";
import { normalizeLanguages } from "@/lib/apps/languages";
import { normalizeAppPricing } from "@/types/app";
import { getAdminDb, isAdminUsingEmulators } from "@/lib/firebase/admin";
import { COLLECTIONS, wikidataAttributionSchema, type AppRecord, type PublicApp, type TimestampValue } from "@/types";
import { SAMPLE_CATALOG_APPS } from "./catalog";
import { filterApprovedApps } from "./filters";
import { toPublicApp } from "./public";
import { pickSlugMatch } from "./slugs";
import { attributionSchema } from "@/lib/fdroid/metadata";

function serializeTimestamp(value: unknown): string {
  if (typeof value === "string") {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (value && typeof value === "object") {
    const candidate = value as TimestampValue & { toDate?: () => Date };
    if (typeof candidate.toDate === "function") {
      return candidate.toDate().toISOString();
    }
    if ("seconds" in candidate && typeof candidate.seconds === "number") {
      return new Date(candidate.seconds * 1000).toISOString();
    }
  }
  return new Date(0).toISOString();
}

function normalizeFirestoreAppDoc(
  id: string,
  data: Record<string, unknown>,
): AppRecord | null {
  if (data.status !== "approved") {
    return null;
  }
  const attribution = attributionSchema.safeParse(data.fdroid);
  const wikidataAttribution = wikidataAttributionSchema.safeParse(data.wikidata);

  return {
    id,
    slug: String(data.slug ?? id),
    name: String(data.name ?? ""),
    tagline: String(data.tagline ?? ""),
    description: String(data.description ?? ""),
    iconUrl: typeof data.iconUrl === "string" ? data.iconUrl : "",
    screenshots: normalizeScreenshots(data.screenshots),
    platforms: normalizePlatforms(data.platforms),
    websiteUrl: typeof data.websiteUrl === "string" ? data.websiteUrl : null,
    category: (data.category as AppRecord["category"]) ?? "other",
    pricing: normalizeAppPricing(data.pricing),
    languages: normalizeLanguages(data.languages),
    isOpenSource: Boolean(data.isOpenSource),
    repoUrl: typeof data.repoUrl === "string" ? data.repoUrl : null,
    license: typeof data.license === "string" ? data.license : null,
    themeColor: typeof data.themeColor === "string" ? data.themeColor : null,
    status: "approved",
    moderationNote:
      typeof data.moderationNote === "string" ? data.moderationNote : null,
    featured: Boolean(data.featured),
    ownerId: typeof data.ownerId === "string" ? data.ownerId : "",
    ratingAvg: typeof data.ratingAvg === "number" ? data.ratingAvg : 0,
    ratingCount: typeof data.ratingCount === "number" ? data.ratingCount : 0,
    importedFrom:
      typeof data.importedFrom === "string" ? data.importedFrom : null,
    ...(attribution.success ? { fdroid: attribution.data } : {}),
    ...(wikidataAttribution.success ? { wikidata: wikidataAttribution.data } : {}),
    ownerVerifiedAt: data.ownerVerifiedAt ? serializeTimestamp(data.ownerVerifiedAt) : null,
    ownerVerifiedDomain:
      typeof data.ownerVerifiedDomain === "string" ? data.ownerVerifiedDomain : null,
    ownerVerificationMethod:
      data.ownerVerificationMethod === "dns" || data.ownerVerificationMethod === "manual"
        ? data.ownerVerificationMethod
        : data.ownerVerifiedAt && typeof data.ownerVerifiedDomain === "string"
          ? "dns"
          : null,
    createdAt: serializeTimestamp(data.createdAt),
    updatedAt: serializeTimestamp(data.updatedAt),
  };
}

export function isFirestoreConfigured(): boolean {
  if (isAdminUsingEmulators()) {
    return true;
  }
  const hasProjectId = Boolean(
    process.env.FIREBASE_PROJECT_ID ||
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  );
  const hasServiceAccount = Boolean(
    process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY &&
      hasProjectId,
  );
  if (hasServiceAccount) {
    return true;
  }
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    return true;
  }
  const isCloudRunRuntime = Boolean(
    process.env.K_SERVICE || process.env.CLOUD_RUN_JOB,
  );
  return isCloudRunRuntime && hasProjectId;
}

export interface PublicCatalogResult {
  apps: PublicApp[];
  source: "firestore" | "sample";
}

export async function getPublicCatalog(): Promise<PublicCatalogResult> {
  if (!isFirestoreConfigured()) {
    return {
      apps: filterApprovedApps(SAMPLE_CATALOG_APPS).map(toPublicApp),
      source: "sample",
    };
  }

  try {
    const db = getAdminDb();
    const snapshot = await db
      .collection(COLLECTIONS.APPS)
      .where("status", "==", "approved")
      .get();

    const apps = snapshot.docs
      .map((doc) =>
        normalizeFirestoreAppDoc(doc.id, doc.data() as Record<string, unknown>),
      )
      .filter((app): app is AppRecord => app !== null);

    return {
      apps: filterApprovedApps(apps).map(toPublicApp),
      source: "firestore",
    };
  } catch (error) {
    if (process.env.NODE_ENV !== "test") {
      console.warn(
        "[open-app-store] Falling back to sample catalog because Firestore query failed:",
        error instanceof Error ? error.message : String(error),
      );
    }
    return {
      apps: filterApprovedApps(SAMPLE_CATALOG_APPS).map(toPublicApp),
      source: "sample",
    };
  }
}

export async function getApprovedApps(): Promise<PublicApp[]> {
  const { apps } = await getPublicCatalog();
  return apps;
}

export async function getApprovedAppBySlug(
  slug: string,
): Promise<PublicApp | null> {
  const normalizedSlug = slug.trim().toLowerCase();
  if (!normalizedSlug) {
    return null;
  }

  if (!isFirestoreConfigured()) {
    return (
      filterApprovedApps(SAMPLE_CATALOG_APPS).map(toPublicApp).find(
        (app) => app.slug === normalizedSlug,
      ) ?? null
    );
  }

  try {
    const db = getAdminDb();
    const snapshot = await db
      .collection(COLLECTIONS.APPS)
      .where("slug", "==", normalizedSlug)
      .where("status", "==", "approved")
      .get();

    const doc = await pickSlugMatch(db, normalizedSlug, snapshot.docs);
    if (!doc) {
      return null;
    }
    const app = normalizeFirestoreAppDoc(
      doc.id,
      doc.data() as Record<string, unknown>,
    );
    return app && toPublicApp(app);
  } catch (error) {
    if (process.env.NODE_ENV !== "test") {
      console.warn(
        "[open-app-store] Falling back to sample catalog for slug lookup:",
        error instanceof Error ? error.message : String(error),
      );
    }
    return (
      filterApprovedApps(SAMPLE_CATALOG_APPS).map(toPublicApp).find(
        (app) => app.slug === normalizedSlug,
      ) ?? null
    );
  }
}
