import { z } from "zod";
import { isLanguageCode, MAX_APP_LANGUAGES } from "@/lib/apps/languages";
import type { TimestampValue } from "./common";

export const APP_PLATFORM_KEYS = [
  "pwa",
  "ios",
  "android",
  "macos",
  "windows",
  "linux",
  "web",
] as const;

export type AppPlatformKey = (typeof APP_PLATFORM_KEYS)[number];

export const APP_CATEGORIES = [
  "productivity",
  "developer-tools",
  "design",
  "utilities",
  "communication",
  "media",
  "writing",
  "finance",
  "education",
  "health",
  "games",
  "other",
] as const;

export type AppCategory = (typeof APP_CATEGORIES)[number];

export const APP_PRICING_OPTIONS = ["unknown", "free", "freemium", "paid"] as const;
export type AppPricing = (typeof APP_PRICING_OPTIONS)[number];

/** Missing and unrecognized values are never evidence that an app is free. */
export function normalizeAppPricing(value: unknown): AppPricing {
  return typeof value === "string" &&
    (APP_PRICING_OPTIONS as readonly string[]).includes(value)
    ? (value as AppPricing)
    : "unknown";
}

export const APP_STATUSES = ["pending", "approved", "rejected"] as const;
export type AppStatus = (typeof APP_STATUSES)[number];

export const OWNER_VERIFICATION_METHODS = ["dns", "manual"] as const;
export type OwnerVerificationMethod =
  (typeof OWNER_VERIFICATION_METHODS)[number];

export interface PlatformLink {
  url: string;
  label?: string;
  minVersion?: string;
}

export interface PwaPlatformLink extends PlatformLink {
  manifestUrl?: string;
  offlineCapable?: boolean;
  installNotes?: string;
}

export interface AppPlatforms {
  pwa?: PwaPlatformLink;
  ios?: PlatformLink;
  android?: PlatformLink;
  macos?: PlatformLink;
  windows?: PlatformLink;
  linux?: PlatformLink;
  web?: PlatformLink;
}

export interface AppRecord {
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
  languages?: string[];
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
  /** Source-supplied attribution, never proof of ownership. */
  fdroid?: {
    packageId: string;
    sourceUrl: string;
    developer: string | null;
    categories: string[];
    metadataUrl: string;
    batchId: string;
  };
  /** Source-supplied attribution from Wikidata, never proof of ownership. */
  wikidata?: {
    qid: string;
    sourceUrl: string;
    developer: string | null;
    mode: "imported" | "enriched";
    addedPlatforms: AppPlatformKey[];
    batchId: string;
  };
  /** Set only by the server after a successful domain proof or manual admin verification. */
  ownerVerifiedAt?: TimestampValue | null;
  ownerVerifiedDomain?: string | null;
  ownerVerificationMethod?: OwnerVerificationMethod | null;
  /** Internal audit fields for manual admin review (omitted from public catalog responses). */
  ownerVerifiedBy?: string | null;
  ownerVerificationReason?: string | null;
  createdAt: TimestampValue;
  updatedAt: TimestampValue;
  /** Content fingerprint, present only in admin API responses. */
  revision?: string;
}

/** An app as anonymous visitors see it; built only by `toPublicApp`. */
export type PublicApp = Omit<
  AppRecord,
  | "moderationNote"
  | "ownerId"
  | "importedFrom"
  | "fdroid"
  | "wikidata"
  | "ownerVerifiedBy"
  | "ownerVerificationReason"
  | "revision"
> & {
  fdroid?: Pick<
    NonNullable<AppRecord["fdroid"]>,
    "sourceUrl" | "developer" | "categories"
  >;
  wikidata?: Pick<
    NonNullable<AppRecord["wikidata"]>,
    "qid" | "sourceUrl" | "developer" | "mode" | "addedPlatforms"
  >;
};

export const wikidataAttributionSchema = z
  .object({
    qid: z.string().regex(/^Q\d+$/),
    sourceUrl: z.string(),
    developer: z.string().max(500).nullable(),
    mode: z.enum(["imported", "enriched"]),
    addedPlatforms: z.array(z.enum(APP_PLATFORM_KEYS)).max(7),
    batchId: z.string().trim().min(1).max(120),
  })
  .refine(
    (value) => value.sourceUrl === `https://www.wikidata.org/wiki/${value.qid}`,
    { message: "Wikidata sourceUrl must match the item QID." },
  );

export type WikidataAttribution = z.infer<typeof wikidataAttributionSchema>;

const httpUrlSchema = z
  .string()
  .trim()
  .url()
  .refine(
    (value) => value.startsWith("https://") || value.startsWith("http://"),
    { message: "URL must start with https:// or http://" },
  )
  .refine((value) => !/\s/.test(value), { message: "URL must not contain spaces." });

export const platformLinkSchema = z.object({
  url: httpUrlSchema.max(2048),
  label: z.string().trim().min(1).max(60).optional(),
  minVersion: z.string().trim().min(1).max(40).optional(),
});

export const pwaPlatformLinkSchema = platformLinkSchema.extend({
  manifestUrl: httpUrlSchema.max(2048).optional(),
  offlineCapable: z.boolean().optional(),
  installNotes: z.string().trim().min(1).max(500).optional(),
});

export const appPlatformsSchema = z
  .object({
    pwa: pwaPlatformLinkSchema.optional(),
    ios: platformLinkSchema.optional(),
    android: platformLinkSchema.optional(),
    macos: platformLinkSchema.optional(),
    windows: platformLinkSchema.optional(),
    linux: platformLinkSchema.optional(),
    web: platformLinkSchema.optional(),
  })
  .strict()
  .refine(
    (platforms) => Object.values(platforms).some((entry) => entry !== undefined),
    { message: "At least one platform link is required." },
  );

export const appSlugSchema = z
  .string()
  .trim()
  .min(2)
  .max(80)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: "Slug must be lowercase alphanumeric words separated by hyphens.",
  });

export const hexColorSchema = z
  .string()
  .trim()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, {
    message: "Theme color must be a valid hex color (e.g. #111111).",
  });

export const appSubmissionSchema = z
  .object({
    slug: appSlugSchema,
    name: z.string().trim().min(1).max(80),
    tagline: z.string().trim().min(1).max(160),
    description: z.string().trim().min(1).max(8000),
    iconUrl: httpUrlSchema.max(2048),
    screenshots: z.array(httpUrlSchema.max(2048)).max(12).default([]),
    platforms: appPlatformsSchema,
    websiteUrl: httpUrlSchema.max(2048).nullable().default(null),
    category: z.enum(APP_CATEGORIES),
    pricing: z.enum(APP_PRICING_OPTIONS),
    languages: z.array(z.string().refine(isLanguageCode, "Invalid language code")).max(MAX_APP_LANGUAGES).refine((codes) => new Set(codes).size === codes.length, "Duplicate language").optional(),
    isOpenSource: z.boolean(),
    repoUrl: httpUrlSchema.max(2048).nullable().default(null),
    license: z.string().trim().min(1).max(60).nullable().default(null),
    themeColor: hexColorSchema.nullable().default(null),
    importedFrom: z.string().trim().min(1).max(120).nullable().default(null),
  })
  .superRefine((data, ctx) => {
    if (data.isOpenSource && !data.repoUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["repoUrl"],
        message: "Open-source apps must include a repository URL.",
      });
    }
  });

export type AppSubmissionInput = z.infer<typeof appSubmissionSchema>;

export const appModerationSchema = z.object({
  status: z.enum(APP_STATUSES),
  moderationNote: z.string().trim().max(1000).nullable().default(null),
  featured: z.boolean().optional(),
  revision: z.string().min(1).max(128),
});

export type AppModerationInput = z.infer<typeof appModerationSchema>;

export const ownerVerificationActionSchema = z.object({
  action: z.enum(["verify", "revoke"]),
  reason: z
    .string()
    .trim()
    .min(3, "Please provide a short reason (at least 3 characters).")
    .max(500),
  revision: z.string().min(1).max(128),
});

export type OwnerVerificationActionInput = z.infer<
  typeof ownerVerificationActionSchema
>;
