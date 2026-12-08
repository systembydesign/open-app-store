import type { Metadata } from "next";
import { isRasterImageUrl } from "@/lib/seo/site-url";
import type {
  AppCategory,
  AppPlatformKey,
  AppPricing,
  PublicApp,
} from "@/types";

export const APP_SORT_OPTIONS = ["featured", "top-rated", "newest"] as const;
export type AppSortOption = (typeof APP_SORT_OPTIONS)[number];

export interface PlatformMeta {
  key: AppPlatformKey;
  label: string;
  shortLabel: string;
  defaultActionLabel: string;
}

export const PLATFORM_META: Record<AppPlatformKey, PlatformMeta> = {
  pwa: {
    key: "pwa",
    label: "Progressive Web App",
    shortLabel: "PWA",
    defaultActionLabel: "Open Web App",
  },
  ios: {
    key: "ios",
    label: "iOS",
    shortLabel: "iOS",
    defaultActionLabel: "App Store",
  },
  android: {
    key: "android",
    label: "Android",
    shortLabel: "Android",
    defaultActionLabel: "Google Play",
  },
  macos: {
    key: "macos",
    label: "macOS",
    shortLabel: "macOS",
    defaultActionLabel: "Download for macOS",
  },
  windows: {
    key: "windows",
    label: "Windows",
    shortLabel: "Windows",
    defaultActionLabel: "Download for Windows",
  },
  linux: {
    key: "linux",
    label: "Linux",
    shortLabel: "Linux",
    defaultActionLabel: "Download for Linux",
  },
  web: {
    key: "web",
    label: "Web",
    shortLabel: "Web",
    defaultActionLabel: "Visit Web App",
  },
};

export interface CategoryMeta {
  key: AppCategory;
  label: string;
  description: string;
}

export const CATEGORY_META: Record<AppCategory, CategoryMeta> = {
  productivity: {
    key: "productivity",
    label: "Productivity",
    description: "Focused tools for planning, tasks, and calm daily workflows.",
  },
  "developer-tools": {
    key: "developer-tools",
    label: "Developer Tools",
    description: "Editors, API clients, and local-first utilities for builders.",
  },
  design: {
    key: "design",
    label: "Design",
    description: "Vector canvases, color systems, and visual craft instruments.",
  },
  utilities: {
    key: "utilities",
    label: "Utilities",
    description: "Lightweight everyday helpers built for speed and privacy.",
  },
  communication: {
    key: "communication",
    label: "Communication",
    description: "Messaging, reading, and open-protocol collaboration apps.",
  },
  media: {
    key: "media",
    label: "Media",
    description: "Audio, podcast, and visual playback without clutter.",
  },
  writing: {
    key: "writing",
    label: "Writing",
    description: "Distraction-free notebooks, markdown studios, and journals.",
  },
  finance: {
    key: "finance",
    label: "Finance",
    description: "Transparent budgeting and personal ledger software.",
  },
  education: {
    key: "education",
    label: "Education",
    description: "Spaced repetition, reference guides, and interactive study.",
  },
  health: {
    key: "health",
    label: "Health",
    description: "Mindful habit tracking, focus timers, and wellness logs.",
  },
  games: {
    key: "games",
    label: "Games",
    description: "Tactile puzzles and indie games playable anywhere.",
  },
  other: {
    key: "other",
    label: "Other",
    description: "Independent experiments and cross-category software.",
  },
};

export const PRICING_LABELS: Record<AppPricing, string> = {
  unknown: "Unknown",
  free: "Free",
  freemium: "Freemium",
  paid: "Paid",
};

export const SORT_LABELS: Record<AppSortOption, string> = {
  featured: "Featured",
  "top-rated": "Top Rated",
  newest: "Newest",
};

export function getAvailablePlatformKeys(app: PublicApp): AppPlatformKey[] {
  return (Object.keys(PLATFORM_META) as AppPlatformKey[]).filter((key) =>
    Boolean(app.platforms[key]),
  );
}

export function formatRatingSummary(
  ratingAvg: number,
  ratingCount: number,
): string {
  if (ratingCount <= 0) {
    return "New";
  }
  return `${ratingAvg.toFixed(1)} (${ratingCount})`;
}

export function buildAppDetailMetadata(app: PublicApp): Metadata {
  const categoryLabel = CATEGORY_META[app.category].label;
  const platformSummary = getAvailablePlatformKeys(app)
    .map((key) => PLATFORM_META[key].shortLabel)
    .join(", ");
  const description = `${app.tagline} — Available on ${platformSummary}. ${categoryLabel}${app.isOpenSource ? " · Open Source" : ""}.`;
  const previewImages = [app.screenshots[0], app.iconUrl].filter(isRasterImageUrl);
  const canonicalPath = `/apps/${app.slug}`;
  const ogImages =
    previewImages.length > 0
      ? previewImages.slice(0, 1).map((url) => ({
          url,
          alt: `${app.name} preview`,
        }))
      : [
          {
            url: "/opengraph-image",
            width: 1200,
            height: 630,
            alt: `${app.name} · Open App Store`,
          },
        ];

  return {
    title: app.name,
    description,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      title: `${app.name} · Open App Store`,
      description,
      type: "website",
      siteName: "Open App Store",
      url: canonicalPath,
      images: ogImages,
    },
    twitter: {
      card: "summary_large_image",
      title: `${app.name} · Open App Store`,
      description,
      images: ogImages.map((image) => image.url),
    },
  };
}
