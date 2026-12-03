import { normalizeAppPricing } from "@/types/app";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import {
  COLLECTIONS,
  type AppCategory,
  type AppPlatforms,
  type AppPricing,
  type AppStatus,
} from "@/types";
import { normalizeAppUrl } from "./normalize";
import {
  SYSTEM_SEEDER_OWNER_ID,
  type EnrichedCandidate,
  type SeededAppDocumentData,
  type SeedWriteSummary,
  type WriteItemResult,
} from "./types";

export interface ExistingAppSnapshot {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  iconUrl: string;
  screenshots: string[];
  platforms: AppPlatforms;
  websiteUrl: string | null;
  category: AppCategory;
  pricing: AppPricing;
  isOpenSource: boolean;
  repoUrl: string | null;
  license: string | null;
  themeColor: string | null;
  status: AppStatus;
  moderationNote: string | null;
  featured: boolean;
  ownerId: string;
  ratingAvg: number;
  ratingCount: number;
  importedFrom: string | null;
}

export interface SeederStoreAdapter {
  listExistingApps(): Promise<ExistingAppSnapshot[]>;
  createApp(docId: string, data: SeededAppDocumentData): Promise<void>;
  updateApp(
    docId: string,
    data: Partial<SeededAppDocumentData>,
  ): Promise<void>;
}

function getCanonicalAppUrl(platforms: AppPlatforms): string | null {
  const candidate = platforms.pwa?.url ?? platforms.web?.url;
  if (!candidate) {
    return null;
  }
  return normalizeAppUrl(candidate);
}

function mergeImportedFrom(
  existing: string | null,
  incoming: string,
): string {
  const parts = new Set<string>();
  for (const source of [existing ?? "", incoming]) {
    for (const token of source.split(",")) {
      const cleaned = token.trim();
      if (cleaned) {
        parts.add(cleaned);
      }
    }
  }
  return Array.from(parts).join(",").slice(0, 120);
}

function resolveCollisionSafeSlug(
  baseSlug: string,
  takenSlugs: ReadonlySet<string>,
): string {
  if (!takenSlugs.has(baseSlug)) {
    return baseSlug;
  }

  for (let suffix = 2; suffix < 1000; suffix += 1) {
    const suffixText = `-${suffix}`;
    const trimmedBase = baseSlug
      .slice(0, Math.max(2, 80 - suffixText.length))
      .replace(/-+$/g, "");
    const candidate = `${trimmedBase}${suffixText}`;
    if (!takenSlugs.has(candidate)) {
      return candidate;
    }
  }

  return `${baseSlug.slice(0, 68)}-${Date.now().toString(36)}`;
}

function areArraysEqual(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

function arePwaLinksEqual(
  a: AppPlatforms["pwa"],
  b: AppPlatforms["pwa"],
): boolean {
  return (
    (a?.url ?? null) === (b?.url ?? null) &&
    (a?.manifestUrl ?? null) === (b?.manifestUrl ?? null) &&
    Boolean(a?.offlineCapable) === Boolean(b?.offlineCapable)
  );
}

function hasSeederMetadataChanged(
  existing: ExistingAppSnapshot,
  incoming: SeededAppDocumentData,
  mergedImportedFrom: string,
): boolean {
  return (
    existing.name !== incoming.name ||
    existing.tagline !== incoming.tagline ||
    existing.description !== incoming.description ||
    existing.iconUrl !== incoming.iconUrl ||
    !areArraysEqual(existing.screenshots, incoming.screenshots) ||
    !arePwaLinksEqual(existing.platforms.pwa, incoming.platforms.pwa) ||
    existing.category !== incoming.category ||
    existing.themeColor !== incoming.themeColor ||
    (existing.importedFrom ?? null) !== mergedImportedFrom
  );
}

export function isCuratedOrProtectedApp(existing: ExistingAppSnapshot): boolean {
  return existing.ownerId !== SYSTEM_SEEDER_OWNER_ID || existing.featured;
}

export async function seedAppsToStore(
  enriched: readonly EnrichedCandidate[],
  adapter: SeederStoreAdapter,
): Promise<SeedWriteSummary> {
  const existingApps = await adapter.listExistingApps();

  const byCanonicalUrl = new Map<string, ExistingAppSnapshot>();
  const bySlug = new Map<string, ExistingAppSnapshot>();
  const takenSlugs = new Set<string>();

  for (const existing of existingApps) {
    takenSlugs.add(existing.slug);
    bySlug.set(existing.slug, existing);
    const canonical = getCanonicalAppUrl(existing.platforms);
    if (canonical && !byCanonicalUrl.has(canonical)) {
      byCanonicalUrl.set(canonical, existing);
    }
  }

  let created = 0;
  let updated = 0;
  let unchanged = 0;
  let preservedCurated = 0;
  const results: WriteItemResult[] = [];

  for (const item of enriched) {
    const incoming = item.app;
    const incomingCanonicalUrl =
      getCanonicalAppUrl(incoming.platforms) ?? item.canonicalUrl;

    let match = byCanonicalUrl.get(incomingCanonicalUrl);
    if (!match) {
      const slugMatch = bySlug.get(incoming.slug);
      if (slugMatch) {
        const existingCanonical = getCanonicalAppUrl(slugMatch.platforms);
        if (!existingCanonical || existingCanonical === incomingCanonicalUrl) {
          match = slugMatch;
        }
      }
    }

    if (match) {
      if (isCuratedOrProtectedApp(match)) {
        preservedCurated += 1;
        results.push({
          canonicalUrl: incomingCanonicalUrl,
          slug: match.slug,
          docId: match.id,
          action: "preserved_curated",
          reason: match.featured
            ? "Existing app is featured."
            : `Owned by ${match.ownerId}.`,
        });
        continue;
      }

      const mergedImportedFrom = mergeImportedFrom(
        match.importedFrom,
        incoming.importedFrom,
      );

      if (!hasSeederMetadataChanged(match, incoming, mergedImportedFrom)) {
        unchanged += 1;
        results.push({
          canonicalUrl: incomingCanonicalUrl,
          slug: match.slug,
          docId: match.id,
          action: "unchanged",
        });
        continue;
      }

      const nextPlatforms: AppPlatforms = {
        ...match.platforms,
        pwa: incoming.platforms.pwa,
      };

      await adapter.updateApp(match.id, {
        name: incoming.name,
        tagline: incoming.tagline,
        description: incoming.description,
        iconUrl: incoming.iconUrl,
        screenshots: incoming.screenshots,
        platforms: nextPlatforms,
        category: incoming.category,
        themeColor: incoming.themeColor,
        importedFrom: mergedImportedFrom,
      });

      match.name = incoming.name;
      match.tagline = incoming.tagline;
      match.description = incoming.description;
      match.iconUrl = incoming.iconUrl;
      match.screenshots = incoming.screenshots;
      match.platforms = nextPlatforms;
      match.category = incoming.category;
      match.themeColor = incoming.themeColor;
      match.importedFrom = mergedImportedFrom;

      updated += 1;
      results.push({
        canonicalUrl: incomingCanonicalUrl,
        slug: match.slug,
        docId: match.id,
        action: "updated",
      });
      continue;
    }

    const uniqueSlug = resolveCollisionSafeSlug(incoming.slug, takenSlugs);
    const payload: SeededAppDocumentData = {
      ...incoming,
      slug: uniqueSlug,
    };

    await adapter.createApp(uniqueSlug, payload);

    const createdSnapshot: ExistingAppSnapshot = {
      id: uniqueSlug,
      ...payload,
    };
    takenSlugs.add(uniqueSlug);
    bySlug.set(uniqueSlug, createdSnapshot);
    byCanonicalUrl.set(incomingCanonicalUrl, createdSnapshot);

    created += 1;
    results.push({
      canonicalUrl: incomingCanonicalUrl,
      slug: uniqueSlug,
      docId: uniqueSlug,
      action: "created",
    });
  }

  return {
    created,
    updated,
    unchanged,
    preservedCurated,
    results,
  };
}

export function createFirestoreAdminAdapter(): SeederStoreAdapter {
  const db = getAdminDb();

  return {
    async listExistingApps(): Promise<ExistingAppSnapshot[]> {
      const snapshot = await db.collection(COLLECTIONS.APPS).get();
      return snapshot.docs.map((doc) => {
        const data = doc.data() as Record<string, unknown>;
        return {
          id: doc.id,
          slug: String(data.slug ?? doc.id),
          name: String(data.name ?? ""),
          tagline: String(data.tagline ?? ""),
          description: String(data.description ?? ""),
          iconUrl: typeof data.iconUrl === "string" ? data.iconUrl : "",
          screenshots: Array.isArray(data.screenshots)
            ? data.screenshots.filter((s): s is string => typeof s === "string")
            : [],
          platforms:
            data.platforms && typeof data.platforms === "object"
              ? (data.platforms as AppPlatforms)
              : {},
          websiteUrl:
            typeof data.websiteUrl === "string" ? data.websiteUrl : null,
          category: (data.category as AppCategory) ?? "other",
          pricing: normalizeAppPricing(data.pricing),
          isOpenSource: Boolean(data.isOpenSource),
          repoUrl: typeof data.repoUrl === "string" ? data.repoUrl : null,
          license: typeof data.license === "string" ? data.license : null,
          themeColor:
            typeof data.themeColor === "string" ? data.themeColor : null,
          status:
            data.status === "approved" ||
            data.status === "rejected" ||
            data.status === "pending"
              ? data.status
              : "pending",
          moderationNote:
            typeof data.moderationNote === "string"
              ? data.moderationNote
              : null,
          featured: Boolean(data.featured),
          ownerId: typeof data.ownerId === "string" ? data.ownerId : "",
          ratingAvg: typeof data.ratingAvg === "number" ? data.ratingAvg : 0,
          ratingCount:
            typeof data.ratingCount === "number" ? data.ratingCount : 0,
          importedFrom:
            typeof data.importedFrom === "string" ? data.importedFrom : null,
        };
      });
    },

    async createApp(docId: string, data: SeededAppDocumentData): Promise<void> {
      await db
        .collection(COLLECTIONS.APPS)
        .doc(docId)
        .set({
          ...data,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
    },

    async updateApp(
      docId: string,
      data: Partial<SeededAppDocumentData>,
    ): Promise<void> {
      await db
        .collection(COLLECTIONS.APPS)
        .doc(docId)
        .update({
          ...data,
          updatedAt: FieldValue.serverTimestamp(),
        });
    },
  };
}
