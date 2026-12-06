import { createHash } from "node:crypto";
import { isIP } from "node:net";
import { z } from "zod";
import { appSubmissionSchema, type AppCategory, type AppRecord } from "@/types";

export const BATCH_ID = "fdroid-pilot-50-v1";
export const INDEX_URL = "https://f-droid.org/repo/index-v2.json";
export const PILOT_COUNT = 50;
const localized = z.record(z.string(), z.string()).default({});
const image = z.object({ name: z.string() });
const images = z.record(z.string(), image).default({});
const metadataSchema = z.object({
  name: localized, summary: localized, description: localized,
  categories: z.array(z.string()).default([]), license: z.string(),
  authorName: z.string().optional(), sourceCode: z.string(), webSite: z.string().optional(),
  lastUpdated: z.number(), icon: images,
  screenshots: z.record(z.string(), z.record(z.string(), z.array(image))).default({}),
});
export const indexSchema = z.object({
  repo: z.object({ timestamp: z.number() }),
  packages: z.record(z.string(), z.object({
    metadata: z.unknown(),
    versions: z.record(z.string(), z.object({
      added: z.number(), antiFeatures: z.record(z.string(), z.unknown()).optional(),
    })),
  })),
});

export function plainText(value: string): string {
  // This is a lossy text conversion, never an HTML renderer. React also escapes it.
  return value.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<\s*br\s*\/?\s*>|<\/(?:p|div|ul|ol)>/gi, "\n\n")
    .replace(/<li\b[^>]*>/gi, "\n• ").replace(/<[^>]*>/g, "")
    .replace(/&(?:amp|lt|gt|quot|apos|nbsp);/g, (entity) => ({
      "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&apos;": "'", "&nbsp;": " ",
    })[entity] ?? entity)
    .replace(/&#(x[0-9a-f]+|[0-9]+);/gi, (_, code: string) => {
      const n = code.startsWith("x") || code.startsWith("X") ? parseInt(code.slice(1), 16) : Number(code);
      return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "";
    }).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")
    .replace(/\n{3,}/g, "\n\n").trim();
}

export function destinationUrl(value: string | undefined): string | null {
  if (!value || value.length > 2048) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || url.username || url.password || url.port ||
      isIP(host.replace(/^\[|\]$/g, "")) || !host.includes(".") ||
      /(?:^|\.)(?:localhost|local|internal|test|invalid)$/.test(host) ||
      /\.(?:apk|aab|exe|dmg|zip)$/i.test(url.pathname)) return null;
    return url.href;
  } catch { return null; }
}

export function imageUrl(name: string, packageId: string): string | null {
  // Index names are repo-root paths, not arbitrary URLs. Never proxy images/APKs.
  if (!name.startsWith(`/${packageId}/`) || /[\\?#%]/.test(name) ||
    name.split("/").some((part) => part === "." || part === "..") ||
    !/\.(?:png|jpe?g)$/i.test(name)) return null;
  const url = new URL(`https://f-droid.org/repo${name}`);
  return url.origin === "https://f-droid.org" && url.pathname.startsWith(`/repo/${packageId}/`)
    ? url.href : null;
}

const CATEGORY_MAP: Record<string, AppCategory> = {
  Games: "games", Money: "finance", ScienceEducation: "education", Education: "education",
  SportsHealth: "health", Health: "health", Writing: "writing", Reading: "writing",
  Development: "developer-tools", Graphics: "design", Multimedia: "media",
  Connectivity: "communication", Internet: "communication", PhoneSMS: "communication",
  Security: "utilities", System: "utilities", Time: "productivity", Office: "productivity",
  "Finance Manager": "finance", Wallet: "finance", "Market & Price": "finance",
  "Science & Education": "education", "Sports & Health": "health", "Health Manager": "health",
  "Phone & SMS": "communication", Note: "productivity", Task: "productivity",
  "Calendar & Agenda": "productivity", Schedule: "productivity", Timer: "productivity",
};
export function categoryFor(categories: string[]): AppCategory {
  if (categories.some((c) => c.endsWith(" Game") || c === "Games")) return "games";
  return categories.map((c) => CATEGORY_MAP[c]).find(Boolean) ?? "other";
}

/** Exactly 24 calendar months, anchored to the main repository's own index timestamp. */
export function updatedWithin24Months(lastUpdated: number, indexTimestamp: number): boolean {
  if (!Number.isFinite(lastUpdated) || !Number.isFinite(indexTimestamp)) return false;
  const cutoff = cutoff24Months(indexTimestamp);
  return lastUpdated >= cutoff && lastUpdated <= indexTimestamp;
}

export function cutoff24Months(indexTimestamp: number): number {
  const indexDate = new Date(indexTimestamp);
  const targetMonth = indexDate.getUTCMonth() - 24;
  const targetYear = indexDate.getUTCFullYear() + Math.floor(targetMonth / 12);
  const normalizedMonth = (targetMonth % 12 + 12) % 12;
  const day = indexDate.getUTCDate();
  const lastDayInTargetMonth = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  const cutoff = Date.UTC(targetYear, normalizedMonth, Math.min(day, lastDayInTargetMonth), indexDate.getUTCHours(), indexDate.getUTCMinutes(), indexDate.getUTCSeconds(), indexDate.getUTCMilliseconds());
  return cutoff;
}

export function auditIndex(raw: unknown) {
  const index = indexSchema.parse(raw);
  let eligiblePackages = 0, availableTextMaterials = 0, availableImageUrls = 0;
  for (const [id, pkg] of Object.entries(index.packages)) {
    if (!/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+$/.test(id)) continue;
    const parsed = metadataSchema.safeParse(pkg.metadata);
    if (!parsed.success) continue;
    const m = parsed.data;
    const newest = Object.values(pkg.versions).sort((a, b) => b.added - a.added)[0];
    if (!newest || Object.keys(newest.antiFeatures ?? {}).length || !updatedWithin24Months(m.lastUpdated, index.repo.timestamp)) continue;
    eligiblePackages++;
    const textCount = [m.name["en-US"], m.summary["en-US"], m.description["en-US"]].filter((v) => typeof v === "string" && plainText(v).length > 0).length;
    const iconCount = m.icon["en-US"] && imageUrl(m.icon["en-US"]!.name, id) ? 1 : 0;
    const screenshotCount = Object.entries(m.screenshots).sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([, locales]) => locales["en-US"] ?? [])
      .flatMap((image) => imageUrl(image.name, id) ?? []).slice(0, 6).length;
    availableTextMaterials += textCount;
    availableImageUrls += iconCount + screenshotCount;
  }
  return { indexTimestamp: index.repo.timestamp, eligiblePackages, availableTextMaterials, availableImageUrls };
}

export interface FdroidAttribution {
  packageId: string;
  sourceUrl: string;
  developer: string | null;
  categories: string[];
  metadataUrl: string;
  batchId: string;
}
export type PilotApp = AppRecord & { fdroid: FdroidAttribution };
export interface PilotBatch {
  batchId: typeof BATCH_ID;
  indexUrl: typeof INDEX_URL;
  indexSha256: string;
  indexTimestamp: number;
  apps: PilotApp[];
}
export const attributionSchema = z.object({
  packageId: z.string().regex(/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+$/),
  sourceUrl: z.string(), developer: z.string().max(500).nullable(),
  categories: z.array(z.string().max(100)).max(30), metadataUrl: z.string(), batchId: z.literal(BATCH_ID),
}).refine((value) => value.sourceUrl === `https://f-droid.org/packages/${value.packageId}/` &&
  value.metadataUrl === `https://gitlab.com/fdroid/fdroiddata/-/blob/master/metadata/${value.packageId}.yml`);

export function validateBatch(batch: PilotBatch, expectedCount: number | null = PILOT_COUNT): void {
  if (batch.batchId !== BATCH_ID || batch.indexUrl !== INDEX_URL || !/^[a-f0-9]{64}$/.test(batch.indexSha256) ||
    (expectedCount === null ? batch.apps.length === 0 : batch.apps.length !== expectedCount) ||
    new Set(batch.apps.map((app) => app.id)).size !== batch.apps.length ||
    new Set(batch.apps.map((app) => app.fdroid.packageId)).size !== batch.apps.length ||
    new Set(batch.apps.map((app) => app.fdroid.sourceUrl)).size !== batch.apps.length) throw new Error("Invalid F-Droid selection.");
  for (const app of batch.apps) {
    appSubmissionSchema.parse(app);
    attributionSchema.parse(app.fdroid);
    if (app.id !== app.slug || app.ownerId !== "system-seeder" || app.ownerVerifiedAt || app.ownerVerifiedDomain ||
      app.ownerVerificationMethod || app.ownerVerifiedBy || app.ownerVerificationReason || app.featured ||
      app.importedFrom !== BATCH_ID || app.status !== "approved" || app.ratingCount !== 0 || app.ratingAvg !== 0 ||
      app.pricing !== "unknown" ||
      app.platforms.android?.url !== app.fdroid.sourceUrl || app.platforms.android.label !== "View on F-Droid" ||
      Object.keys(app.platforms).length !== 1 || !destinationUrl(app.repoUrl ?? undefined) ||
      (app.websiteUrl && !destinationUrl(app.websiteUrl)) ||
      ![app.iconUrl, ...app.screenshots].every((url) => url.startsWith("https://f-droid.org/repo/") && imageUrl(decodeURI(new URL(url).pathname.slice(5)), app.fdroid.packageId) === url) ||
      !Number.isFinite(Date.parse(String(app.createdAt))) || !Number.isFinite(Date.parse(String(app.updatedAt)))) {
      throw new Error(`Unsafe pilot record: ${app.id}`);
    }
  }
}
export function fingerprint(value: unknown): string {
  // Stable across Firestore's key ordering.
  function stable(v: unknown): unknown {
    if (Array.isArray(v)) return v.map(stable);
    if (v && typeof v === "object" && "toDate" in v && typeof v.toDate === "function") return v.toDate().toISOString();
    if (v instanceof Date) return v.toISOString();
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)).map(([k, x]) => [k, stable(x)]));
    return v;
  }
  return createHash("sha256").update(JSON.stringify(stable(value))).digest("hex");
}

export function selectProduction(raw: unknown, indexSha256: string): PilotBatch {
  const index = indexSchema.parse(raw);
  const candidates: PilotApp[] = [];
  const time = new Date(index.repo.timestamp).toISOString();
  for (const [id, pkg] of Object.entries(index.packages).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    if (!/^[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+)+$/.test(id)) continue;
    const parsed = metadataSchema.safeParse(pkg.metadata);
    if (!parsed.success) continue;
    const m = parsed.data;
    const newest = Object.values(pkg.versions).sort((a, b) => b.added - a.added)[0];
    // Eligible means present in the main index, updated within 24 months, with
    // a release and no anti-feature warnings on its newest release.
    if (!newest || Object.keys(newest.antiFeatures ?? {}).length ||
      !updatedWithin24Months(m.lastUpdated, index.repo.timestamp)) continue;
    const name = plainText(m.name["en-US"] ?? "");
    const tagline = plainText(m.summary["en-US"] ?? "");
    const description = plainText(m.description["en-US"] ?? "");
    const icon = m.icon["en-US"];
    const iconUrl = icon && imageUrl(icon.name, id);
    const screenshots = Object.entries(m.screenshots).sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([, locales]) => locales["en-US"] ?? []).flatMap((i) => imageUrl(i.name, id) ?? []).slice(0, 6);
    const repoUrl = destinationUrl(m.sourceCode);
    if (!name || !tagline || description.length < 80 || !iconUrl || !screenshots.length || !repoUrl) continue;
    const slug = `fdroid-${id.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 57).replace(/-+$/g, "")}-${createHash("sha256").update(id).digest("hex").slice(0, 8)}`;
    const sourceUrl = `https://f-droid.org/packages/${id}/`;
    const submission = appSubmissionSchema.safeParse({
      slug, name, tagline, description: description.slice(0, 8000), iconUrl, screenshots,
      platforms: { android: { url: sourceUrl, label: "View on F-Droid" } },
      websiteUrl: destinationUrl(m.webSite), category: categoryFor(m.categories),
      pricing: "unknown", isOpenSource: true, repoUrl, license: m.license, themeColor: null,
      importedFrom: BATCH_ID,
    });
    if (!submission.success) continue;
    candidates.push({ ...submission.data, id: slug, status: "approved", moderationNote: null,
      featured: false, ownerId: "system-seeder", ownerVerifiedAt: null, ownerVerifiedDomain: null,
      ratingAvg: 0, ratingCount: 0, createdAt: time, updatedAt: time,
      fdroid: { packageId: id, sourceUrl, developer: m.authorName ? plainText(m.authorName) || null : null,
        categories: m.categories.map(plainText), batchId: BATCH_ID,
        metadataUrl: `https://gitlab.com/fdroid/fdroiddata/-/blob/master/metadata/${id}.yml` },
    });
  }
  if (candidates.length === 0) throw new Error("Insufficient eligible apps for the F-Droid import.");
  const batch: PilotBatch = { batchId: BATCH_ID, indexUrl: INDEX_URL, indexSha256, indexTimestamp: index.repo.timestamp, apps: candidates };
  validateBatch(batch, null);
  return batch;
}

export function selectPilot(raw: unknown, indexSha256: string): PilotBatch {
  const selection = selectProduction(raw, indexSha256);
  const candidates = selection.apps;
  // Round-robin categories, package-ID ordering within each category.
  const groups = new Map<AppCategory, PilotApp[]>();
  for (const app of candidates) groups.set(app.category, [...(groups.get(app.category) ?? []), app]);
  const apps: PilotApp[] = [];
  while (apps.length < PILOT_COUNT) {
    let added = 0;
    for (const category of [...groups.keys()].sort()) {
      const app = groups.get(category)!.shift();
      if (app && apps.length < PILOT_COUNT) { apps.push(app); added++; }
    }
    if (!added) throw new Error("Insufficient eligible apps for the exact 50-app pilot.");
  }
  const pilot = { ...selection, apps };
  validateBatch(pilot);
  return pilot;
}
