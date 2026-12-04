import { normalizeLanguages } from "@/lib/apps/languages";
import { normalizeAppPricing } from "@/types/app";
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import {
  getFirebaseDb,
  isFirebaseClientConfigured,
} from "@/lib/firebase/client";
import {
  appSubmissionSchema,
  COLLECTIONS,
  type AppRecord,
  type AppSubmissionInput,
  type TimestampValue,
} from "@/types";

function serializeClientTimestamp(value: unknown): string {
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
  return new Date().toISOString();
}

export function normalizeAppDoc(
  id: string,
  data: Record<string, unknown>,
): AppRecord {
  const status =
    data.status === "approved" ||
    data.status === "rejected" ||
    data.status === "pending"
      ? data.status
      : "pending";

  return {
    id,
    slug: String(data.slug ?? id),
    name: String(data.name ?? ""),
    tagline: String(data.tagline ?? ""),
    description: String(data.description ?? ""),
    iconUrl: typeof data.iconUrl === "string" ? data.iconUrl : "",
    screenshots: Array.isArray(data.screenshots)
      ? data.screenshots.filter((item): item is string => typeof item === "string")
      : [],
    platforms:
      data.platforms && typeof data.platforms === "object"
        ? (data.platforms as AppRecord["platforms"])
        : {},
    websiteUrl: typeof data.websiteUrl === "string" ? data.websiteUrl : null,
    category: (data.category as AppRecord["category"]) ?? "other",
    pricing: normalizeAppPricing(data.pricing),
    languages: normalizeLanguages(data.languages),
    isOpenSource: Boolean(data.isOpenSource),
    repoUrl: typeof data.repoUrl === "string" ? data.repoUrl : null,
    license: typeof data.license === "string" ? data.license : null,
    themeColor: typeof data.themeColor === "string" ? data.themeColor : null,
    status,
    moderationNote:
      typeof data.moderationNote === "string" ? data.moderationNote : null,
    featured: Boolean(data.featured),
    ownerId: typeof data.ownerId === "string" ? data.ownerId : "",
    ratingAvg: typeof data.ratingAvg === "number" ? data.ratingAvg : 0,
    ratingCount: typeof data.ratingCount === "number" ? data.ratingCount : 0,
    importedFrom:
      typeof data.importedFrom === "string" ? data.importedFrom : null,
    ownerVerifiedAt: data.ownerVerifiedAt ? serializeClientTimestamp(data.ownerVerifiedAt) : null,
    ownerVerifiedDomain:
      typeof data.ownerVerifiedDomain === "string" ? data.ownerVerifiedDomain : null,
    ownerVerificationMethod:
      data.ownerVerificationMethod === "dns" || data.ownerVerificationMethod === "manual"
        ? data.ownerVerificationMethod
        : data.ownerVerifiedAt && typeof data.ownerVerifiedDomain === "string"
          ? "dns"
          : null,
    ownerVerifiedBy:
      typeof data.ownerVerifiedBy === "string" ? data.ownerVerifiedBy : null,
    ownerVerificationReason:
      typeof data.ownerVerificationReason === "string" ? data.ownerVerificationReason : null,
    createdAt: serializeClientTimestamp(data.createdAt),
    updatedAt: serializeClientTimestamp(data.updatedAt),
  };
}

export function subscribeDeveloperApps(
  ownerId: string,
  onApps: (apps: AppRecord[]) => void,
  onError?: (error: Error) => void,
): Unsubscribe {
  if (!isFirebaseClientConfigured()) {
    onApps([]);
    return () => {};
  }

  const db = getFirebaseDb();
  const appsQuery = query(
    collection(db, COLLECTIONS.APPS),
    where("ownerId", "==", ownerId),
    orderBy("createdAt", "desc"),
  );

  return onSnapshot(
    appsQuery,
    (snapshot) => {
      const apps = snapshot.docs.map((item) =>
        normalizeAppDoc(item.id, item.data() as Record<string, unknown>),
      );
      onApps(apps);
    },
    (error) => {
      onError?.(error);
    },
  );
}

export function generateDraftAppId(): string {
  if (isFirebaseClientConfigured()) {
    try {
      const db = getFirebaseDb();
      return doc(collection(db, COLLECTIONS.APPS)).id;
    } catch {
      // Fallback below
    }
  }
  return `app_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function createDeveloperApp(
  ownerId: string,
  input: AppSubmissionInput,
  appId?: string,
): Promise<string> {
  if (!isFirebaseClientConfigured()) {
    throw new Error("Firebase is not configured in this environment.");
  }

  const parsed = appSubmissionSchema.parse(input);
  const db = getFirebaseDb();
  const docRef = appId
    ? doc(db, COLLECTIONS.APPS, appId)
    : doc(collection(db, COLLECTIONS.APPS));

  await setDoc(docRef, {
    slug: parsed.slug,
    name: parsed.name,
    tagline: parsed.tagline,
    description: parsed.description,
    iconUrl: parsed.iconUrl,
    screenshots: parsed.screenshots,
    platforms: parsed.platforms,
    websiteUrl: parsed.websiteUrl,
    category: parsed.category,
    pricing: parsed.pricing,
    languages: parsed.languages ?? [],
    isOpenSource: parsed.isOpenSource,
    repoUrl: parsed.isOpenSource ? parsed.repoUrl : null,
    license: parsed.isOpenSource ? parsed.license : null,
    themeColor: parsed.themeColor,
    status: "pending",
    moderationNote: null,
    featured: false,
    ownerId,
    ratingAvg: 0,
    ratingCount: 0,
    importedFrom: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  return docRef.id;
}

export async function updateDeveloperApp(
  appId: string,
  input: AppSubmissionInput,
): Promise<void> {
  if (!isFirebaseClientConfigured()) {
    throw new Error("Firebase is not configured in this environment.");
  }

  const parsed = appSubmissionSchema.parse(input);
  const db = getFirebaseDb();

  // Only update developer-editable fields; moderation, featured, rating, ownerId, and createdAt remain untouched.
  await updateDoc(doc(db, COLLECTIONS.APPS, appId), {
    slug: parsed.slug,
    name: parsed.name,
    tagline: parsed.tagline,
    description: parsed.description,
    iconUrl: parsed.iconUrl,
    screenshots: parsed.screenshots,
    platforms: parsed.platforms,
    websiteUrl: parsed.websiteUrl,
    category: parsed.category,
    pricing: parsed.pricing,
    languages: parsed.languages ?? [],
    isOpenSource: parsed.isOpenSource,
    repoUrl: parsed.isOpenSource ? parsed.repoUrl : null,
    license: parsed.isOpenSource ? parsed.license : null,
    themeColor: parsed.themeColor,
    importedFrom: parsed.importedFrom ?? null,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteDeveloperApp(appId: string): Promise<void> {
  if (!isFirebaseClientConfigured()) {
    throw new Error("Firebase is not configured in this environment.");
  }

  const db = getFirebaseDb();
  await deleteDoc(doc(db, COLLECTIONS.APPS, appId));
}
