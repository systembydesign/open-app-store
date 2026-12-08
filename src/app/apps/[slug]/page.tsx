import { formatLanguages } from "@/lib/apps/languages";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowUpRight, Star } from "lucide-react";
import { AppIcon } from "@/components/apps/AppIcon";
import { OwnerStatus } from "@/components/apps/OwnerStatus";
import { PlatformActionBar } from "@/components/apps/PlatformActionBar";
import { PwaInstallGuide } from "@/components/apps/PwaInstallGuide";
import { ScreenshotGallery } from "@/components/apps/ScreenshotGallery";
import { SaveToListButton } from "@/components/lists/SaveToListButton";
import { ReviewsSection } from "@/components/reviews/ReviewsSection";
import { JsonLd } from "@/components/seo/JsonLd";
import {
  buildAppDetailMetadata,
  CATEGORY_META,
  formatRatingSummary,
  getAvailablePlatformKeys,
  PLATFORM_META,
  PRICING_LABELS,
} from "@/lib/apps";
import { getApprovedAppBySlug } from "@/lib/apps/queries";
import { getReviewsForApp, toPublicReview } from "@/lib/reviews";
import { buildAppJsonLd } from "@/lib/seo";

export const revalidate = 60;

interface AppDetailPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({
  params,
}: AppDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const app = await getApprovedAppBySlug(slug);

  if (!app) {
    return {
      title: "App not found",
    };
  }

  return buildAppDetailMetadata(app);
}

export default async function AppDetailPage({ params }: AppDetailPageProps) {
  const { slug } = await params;
  const app = await getApprovedAppBySlug(slug);

  if (!app) {
    notFound();
  }

  const initialReviews = (await getReviewsForApp(app.id)).map(toPublicReview);
  const availablePlatforms = getAvailablePlatformKeys(app);
  const paragraphs = app.description
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  return (
    <div className="space-y-16">
      <JsonLd data={buildAppJsonLd(app)} />
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-3 text-sm">
        <Link
          href="/browse"
          className="inline-flex items-center gap-1.5 text-ink-secondary transition-colors duration-150 hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to browse</span>
        </Link>
        <span aria-hidden="true" className="text-ink-muted">
          /
        </span>
        <Link
          href={`/browse?category=${app.category}`}
          className="text-ink-muted transition-colors duration-150 hover:text-ink"
        >
          {CATEGORY_META[app.category].label}
        </Link>
      </nav>

      {/* Hero Section */}
      <section className="flex flex-col justify-between gap-8 border-b border-hairline pb-10 lg:flex-row lg:items-start">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-start">
          <AppIcon
            name={app.name}
            iconUrl={app.iconUrl}
            themeColor={app.themeColor}
            size="lg"
          />

          <div className="space-y-3">
            <h1 className="font-serif text-[clamp(2.25rem,4.5vw,3.5rem)] leading-[1.06] font-normal tracking-[-0.03em] text-ink">
              {app.name}
            </h1>
            <p className="max-w-[58ch] text-base leading-relaxed text-ink-secondary">
              {app.tagline}
            </p>
            <OwnerStatus app={app} />
            {app.fdroid && (
              <div className="max-w-[62ch] space-y-1 text-sm text-ink-secondary">
                <p>{app.fdroid.developer ? `Developer attribution supplied by F-Droid: ${app.fdroid.developer}.` : "Developer attribution was not supplied by F-Droid."} This source attribution does not verify ownership.</p>
                <p>Source listing: <a className="underline" href={app.fdroid.sourceUrl} target="_blank" rel="noopener noreferrer">F-Droid</a>. Categories: {app.fdroid.categories.join(", ")}.</p>
                <p>Listing text and metadata are sourced from F-Droid. Icons and screenshots load directly from F-Droid.</p>
              </div>
            )}
            {app.wikidata && app.wikidata.mode === "imported" && (
              <div className="max-w-[62ch] space-y-1 text-sm text-ink-secondary">
                <p>
                  {app.wikidata.developer
                    ? `Developer attribution supplied by Wikidata: ${app.wikidata.developer}.`
                    : "Developer attribution was not supplied by Wikidata."}{" "}
                  This source attribution does not verify ownership.
                </p>
                <p>
                  Structured metadata is sourced from{" "}
                  <a
                    className="underline"
                    href={app.wikidata.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Wikidata ({app.wikidata.qid})
                  </a>{" "}
                  (CC0). Icon/logo loads directly from Wikimedia Commons; external
                  linking does not grant reuse rights.
                </p>
              </div>
            )}
            {app.wikidata && app.wikidata.mode === "enriched" && (
              <p className="max-w-[62ch] text-sm text-ink-secondary">
                Additional store link
                {app.wikidata.addedPlatforms.length === 1 ? "" : "s"} (
                {app.wikidata.addedPlatforms
                  .map((key) => PLATFORM_META[key]?.shortLabel ?? key)
                  .join(", ")}
                ) matched from{" "}
                <a
                  className="underline"
                  href={app.wikidata.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Wikidata ({app.wikidata.qid})
                </a>
                .
              </p>
            )}
            {app.platforms.pwa?.offlineCapable && (
              <p className="text-xs text-ink-muted">Offline support is claimed or inferred from listing data; it has not been measured with an offline test.</p>
            )}
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-1 text-sm text-ink-secondary">
              <Link
                href={`/browse?category=${app.category}`}
                className="font-medium text-ink transition-opacity duration-150 hover:opacity-75"
              >
                {CATEGORY_META[app.category].label}
              </Link>
              <span aria-hidden="true" className="text-ink-muted">
                ·
              </span>
              <span>{PRICING_LABELS[app.pricing]}</span>
              {app.isOpenSource && (
                <>
                  <span aria-hidden="true" className="text-ink-muted">
                    ·
                  </span>
                  {app.repoUrl ? (
                    <a
                      href={app.repoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-oss-fg transition-opacity duration-150 hover:opacity-80"
                    >
                      <span>
                        Open Source{app.license ? ` (${app.license})` : ""}
                      </span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="font-medium text-oss-fg">
                      Open Source{app.license ? ` (${app.license})` : ""}
                    </span>
                  )}
                </>
              )}
            </div>
          </div>
        </div>

        {/* Rating Summary & Favorite List Controls */}
        <div
          data-slot="favorite-lists"
          className="flex shrink-0 flex-wrap items-center gap-4 lg:flex-col lg:items-end"
        >
          <div className="inline-flex items-center gap-2 text-sm text-ink">
            <Star className="h-4 w-4 fill-current text-ink" aria-hidden="true" />
            <span className="font-medium tabular-nums">
              {formatRatingSummary(app.ratingAvg, app.ratingCount)}
            </span>
          </div>

          <SaveToListButton appId={app.id} appName={app.name} />
        </div>
      </section>

      {/* Platform Action Bar & Download Matrix */}
      <PlatformActionBar app={app} />

      {/* Screenshot Gallery */}
      <ScreenshotGallery appName={app.name} screenshots={app.screenshots} />

      {/* About & Metadata */}
      <section
        aria-labelledby="about-heading"
        className="grid gap-10 lg:grid-cols-[1.5fr_0.85fr]"
      >
        <div className="space-y-5">
          <h2
            id="about-heading"
            className="border-b border-hairline pb-4 font-serif text-2xl font-normal tracking-[-0.02em] text-ink"
          >
            About {app.name}
          </h2>
          <div className="max-w-[62ch] space-y-4 text-base leading-relaxed text-ink-secondary">
            {paragraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>
        </div>

        <aside className="gallery-card h-fit space-y-4 rounded-2xl p-6">
          <h3 className="font-serif text-2xl font-normal tracking-[-0.02em] text-ink">
            Details
          </h3>
          <dl className="divide-y divide-hairline text-sm">
            <div className="flex items-center justify-between py-3">
              <dt className="text-ink-muted">Category</dt>
              <dd className="font-medium text-ink">
                <Link
                  href={`/browse?category=${app.category}`}
                  className="hover:underline"
                >
                  {CATEGORY_META[app.category].label}
                </Link>
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-ink-muted">Pricing</dt>
              <dd className="font-medium text-ink">
                {PRICING_LABELS[app.pricing]}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-muted">Languages</dt>
              <dd className="text-right font-medium text-ink">{formatLanguages(app.languages)}</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-muted">Platforms</dt>
              <dd className="text-right font-medium text-ink">
                {availablePlatforms
                  .map((key) => PLATFORM_META[key].shortLabel)
                  .join(", ")}
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-ink-muted">License</dt>
              <dd className="font-medium text-ink">
                {app.isOpenSource ? (app.license ?? "Open Source") : "Proprietary"}
              </dd>
            </div>
            {app.websiteUrl && (
              <div className="flex items-center justify-between py-3">
                <dt className="text-ink-muted">Homepage</dt>
                <dd>
                  <a
                    href={app.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-ink transition-opacity duration-150 hover:opacity-75"
                  >
                    <span>Website</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </dd>
              </div>
            )}
            {app.isOpenSource && app.repoUrl && (
              <div className="flex items-center justify-between py-3">
                <dt className="text-ink-muted">Source code</dt>
                <dd>
                  <a
                    href={app.repoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-ink transition-opacity duration-150 hover:opacity-75"
                  >
                    <span>Repository</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </dd>
              </div>
            )}
          </dl>
        </aside>
      </section>

      {/* Contextual Install PWA Guide */}
      {app.platforms.pwa && (
        <PwaInstallGuide appName={app.name} pwa={app.platforms.pwa} />
      )}

      {/* Ratings & Reviews */}
      <ReviewsSection
        appId={app.id}
        appName={app.name}
        initialRatingAvg={app.ratingAvg}
        initialRatingCount={app.ratingCount}
        initialReviews={initialReviews}
      />
    </div>
  );
}
