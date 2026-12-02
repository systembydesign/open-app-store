import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  ArrowUpRight,
  Bookmark,
  Code2,
  MessageSquare,
  Star,
} from "lucide-react";
import { AppIcon } from "@/components/apps/AppIcon";
import { PlatformActionBar } from "@/components/apps/PlatformActionBar";
import { PwaInstallGuide } from "@/components/apps/PwaInstallGuide";
import { ScreenshotGallery } from "@/components/apps/ScreenshotGallery";
import {
  buildAppDetailMetadata,
  CATEGORY_META,
  formatRatingSummary,
  getAvailablePlatformKeys,
  PLATFORM_META,
  PRICING_LABELS,
} from "@/lib/apps";
import { getApprovedAppBySlug } from "@/lib/apps/queries";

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
      title: "App Not Found",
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

  const availablePlatforms = getAvailablePlatformKeys(app);
  const paragraphs = app.description
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  return (
    <div className="space-y-14">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-3 text-xs">
        <Link
          href="/browse"
          className="inline-flex items-center gap-1.5 text-ink-secondary transition-colors hover:text-ink"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Browse</span>
        </Link>
        <span aria-hidden="true" className="text-ink-muted">
          /
        </span>
        <Link
          href={`/browse?category=${app.category}`}
          className="text-ink-muted transition-colors hover:text-ink"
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
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href={`/browse?category=${app.category}`}
                className="rounded-full bg-subtle px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-ink-secondary transition-colors hover:text-ink"
              >
                {CATEGORY_META[app.category].label}
              </Link>
              <span className="rounded-full border border-hairline px-3 py-1 text-xs text-ink-secondary">
                {PRICING_LABELS[app.pricing]}
              </span>
              {app.isOpenSource && app.repoUrl ? (
                <a
                  href={app.repoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-full bg-oss-bg px-3 py-1 text-xs font-medium text-oss-fg transition-opacity hover:opacity-85"
                >
                  <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Open Source{app.license ? ` · ${app.license}` : ""}
                  </span>
                  <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                </a>
              ) : app.isOpenSource ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-oss-bg px-3 py-1 text-xs font-medium text-oss-fg">
                  <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    Open Source{app.license ? ` · ${app.license}` : ""}
                  </span>
                </span>
              ) : null}
            </div>

            <h1 className="font-serif text-4xl font-normal tracking-tight text-ink sm:text-5xl">
              {app.name}
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-ink-secondary sm:text-lg">
              {app.tagline}
            </p>
          </div>
        </div>

        {/* Rating Summary & Favorite List Slot (wired in Issue #4) */}
        <div
          data-slot="favorite-lists"
          className="flex shrink-0 flex-wrap items-center gap-3 lg:flex-col lg:items-end"
        >
          <div className="inline-flex items-center gap-2 rounded-full border border-hairline bg-surface px-4 py-2 text-sm">
            <Star
              className="h-4 w-4 fill-current text-ink"
              aria-hidden="true"
            />
            <span className="font-mono text-xs text-ink">
              {formatRatingSummary(app.ratingAvg, app.ratingCount)}
            </span>
          </div>

          <button
            type="button"
            disabled
            title="Sign in to save apps to Favorite Lists (coming in Issue #4)"
            className="inline-flex items-center gap-2 rounded-full border border-hairline-strong bg-surface px-4 py-2 text-xs font-medium text-ink-secondary opacity-85"
          >
            <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Save to List</span>
          </button>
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
        <div className="space-y-4">
          <h2
            id="about-heading"
            className="border-b border-hairline pb-3 font-mono text-xs uppercase tracking-[0.16em] text-ink-muted"
          >
            About {app.name}
          </h2>
          <div className="space-y-4 text-base leading-relaxed text-ink-secondary">
            {paragraphs.map((paragraph, index) => (
              <p key={index}>{paragraph}</p>
            ))}
          </div>
        </div>

        <aside className="gallery-card h-fit space-y-4 rounded-2xl p-6">
          <h3 className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted">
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
              <dt className="text-ink-muted">Platforms</dt>
              <dd className="text-right font-mono text-xs text-ink">
                {availablePlatforms
                  .map((key) => PLATFORM_META[key].shortLabel)
                  .join(", ")}
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-ink-muted">License</dt>
              <dd className="font-mono text-xs text-ink">
                {app.isOpenSource ? app.license ?? "Open Source" : "Proprietary"}
              </dd>
            </div>
            {app.isOpenSource && app.repoUrl && (
              <div className="flex items-center justify-between py-3">
                <dt className="text-ink-muted">Source Code</dt>
                <dd>
                  <a
                    href={app.repoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-ink transition-opacity hover:opacity-75"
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

      {/* Ratings & Reviews Placeholder Slot (wired in Issue #4) */}
      <section
        aria-labelledby="reviews-heading"
        data-slot="ratings-reviews"
        className="space-y-5"
      >
        <div className="flex items-baseline justify-between border-b border-hairline pb-3">
          <h2
            id="reviews-heading"
            className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted"
          >
            Ratings &amp; Reviews
          </h2>
          <span className="font-mono text-xs text-ink-muted">
            {formatRatingSummary(app.ratingAvg, app.ratingCount)}
          </span>
        </div>

        <div className="rounded-3xl border border-dashed border-hairline-strong bg-surface/60 p-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div className="space-y-1.5">
              <div className="inline-flex items-center gap-2 text-sm font-medium text-ink">
                <MessageSquare className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                <span>Community reviews arrive in Issue #4</span>
              </div>
              <p className="max-w-xl text-sm leading-relaxed text-ink-secondary">
                Signed-in members will be able to rate {app.name} from 1 to 5
                stars, share short reviews, and organize apps into personal
                favorite lists.
              </p>
            </div>
            <span className="shrink-0 rounded-full border border-hairline bg-canvas px-3.5 py-1.5 font-mono text-xs text-ink-muted">
              Slot Ready · #4
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
