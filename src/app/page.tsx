import Link from "next/link";
import { ArrowRight, ArrowUpRight, Search, Star } from "lucide-react";
import { AppCard } from "@/components/apps/AppCard";
import { AppIcon } from "@/components/apps/AppIcon";
import {
  CATEGORY_META,
  formatRatingSummary,
  getAvailablePlatformKeys,
  getDiscoverSections,
  PLATFORM_META,
  PRICING_LABELS,
} from "@/lib/apps";
import { getApprovedApps } from "@/lib/apps/queries";
import { APP_CATEGORIES } from "@/types";

export const revalidate = 60;

export default async function DiscoverPage() {
  const apps = await getApprovedApps();
  const {
    appOfTheDay,
    editorialPicks,
    openSourceHighlights,
    recentlyAdded,
    categoryCounts,
  } = getDiscoverSections(apps);

  const activeCategories = APP_CATEGORIES.filter(
    (category) => (categoryCounts[category] ?? 0) > 0,
  );

  const featuredScreenshot = appOfTheDay?.screenshots[0] ?? null;
  const featuredPlatforms = appOfTheDay
    ? getAvailablePlatformKeys(appOfTheDay)
        .map((platform) => PLATFORM_META[platform].shortLabel)
        .join(" · ")
    : "";

  return (
    <div className="space-y-20">
      {/* Compact Editorial Masthead + Immediate Catalog Entry */}
      <section className="space-y-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <h1 className="font-serif text-[clamp(2.5rem,5.2vw,4rem)] leading-[1.04] font-normal tracking-[-0.03em] text-ink">
              Open software, curated for every platform.
            </h1>
            <p className="max-w-[58ch] text-base leading-relaxed text-ink-secondary">
              Discover Progressive Web Apps and cross-platform tools with direct
              official links, verified open-source licenses, and zero store
              lock-in.
            </p>
          </div>

          <form
            action="/browse"
            method="get"
            role="search"
            aria-label="Search the catalog"
            className="flex w-full max-w-md flex-col gap-2.5 sm:flex-row lg:shrink-0"
          >
            <label className="relative flex flex-1 items-center">
              <span className="sr-only">Search apps</span>
              <Search
                className="pointer-events-none absolute left-4 h-4 w-4 text-ink-muted"
                aria-hidden="true"
              />
              <input
                type="search"
                name="q"
                placeholder="Search PWAs, macOS, open source..."
                className="h-11 w-full rounded-full border border-hairline-strong bg-surface pr-4 pl-11 text-sm text-ink placeholder:text-ink-muted transition-[border-color] duration-150 focus:border-accent focus:outline-none"
              />
            </label>
            <button
              type="submit"
              className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-accent px-5 text-sm font-medium text-accent-foreground transition-opacity duration-150 hover:opacity-85"
            >
              <span>Explore</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </form>
        </div>

        {/* App of the Day: Single-Layer Editorial Showcase visible above the fold */}
        {appOfTheDay ? (
          <article
            aria-labelledby="featured-app-heading"
            className="gallery-card overflow-hidden rounded-3xl"
          >
            <div className="grid lg:grid-cols-[1.15fr_1fr]">
              {/* Bespoke Art-Directed Visual Stage */}
              <Link
                href={`/apps/${appOfTheDay.slug}`}
                className="group relative flex items-center justify-center border-b border-hairline bg-subtle p-5 sm:p-7 lg:border-r lg:border-b-0"
              >
                {featuredScreenshot ? (
                  <div className="aspect-[16/10] w-full overflow-hidden rounded-2xl border border-hairline bg-surface">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={featuredScreenshot}
                      alt={`${appOfTheDay.name} interface preview`}
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.015]"
                    />
                  </div>
                ) : (
                  <div className="flex aspect-[16/10] w-full items-center justify-center rounded-2xl border border-hairline bg-surface">
                    <AppIcon
                      name={appOfTheDay.name}
                      iconUrl={appOfTheDay.iconUrl}
                      themeColor={appOfTheDay.themeColor}
                      size="lg"
                    />
                  </div>
                )}
              </Link>

              {/* Flat Editorial Metadata & Primary Action */}
              <div className="flex flex-col justify-between gap-6 p-6 sm:p-8 lg:p-10">
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
                    <span className="font-medium text-ink">App of the day</span>
                    <span aria-hidden="true">·</span>
                    <span>{CATEGORY_META[appOfTheDay.category].label}</span>
                    {appOfTheDay.isOpenSource && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-oss-fg">
                          Open Source
                          {appOfTheDay.license
                            ? ` (${appOfTheDay.license})`
                            : ""}
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-start gap-4">
                    <AppIcon
                      name={appOfTheDay.name}
                      iconUrl={appOfTheDay.iconUrl}
                      themeColor={appOfTheDay.themeColor}
                      size="md"
                    />
                    <div className="min-w-0 space-y-1.5">
                      <h2
                        id="featured-app-heading"
                        className="font-serif text-2xl leading-tight font-normal tracking-[-0.02em] text-ink"
                      >
                        <Link
                          href={`/apps/${appOfTheDay.slug}`}
                          className="transition-opacity duration-150 hover:opacity-80"
                        >
                          {appOfTheDay.name}
                        </Link>
                      </h2>
                      <p className="text-base leading-relaxed text-ink-secondary">
                        {appOfTheDay.tagline}
                      </p>
                    </div>
                  </div>

                  <p className="line-clamp-3 max-w-[58ch] text-base leading-relaxed text-ink-secondary">
                    {appOfTheDay.description.split("\n")[0]}
                  </p>
                </div>

                <div className="space-y-4 border-t border-hairline pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink-muted">
                    <span>
                      {PRICING_LABELS[appOfTheDay.pricing]} · {featuredPlatforms}
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-medium text-ink-secondary tabular-nums">
                      <Star
                        className="h-3.5 w-3.5 fill-current text-ink-muted"
                        aria-hidden="true"
                      />
                      {formatRatingSummary(
                        appOfTheDay.ratingAvg,
                        appOfTheDay.ratingCount,
                      )}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <Link
                      href={`/apps/${appOfTheDay.slug}`}
                      className="inline-flex h-10 items-center gap-1.5 rounded-full bg-accent px-5 text-sm font-medium text-accent-foreground transition-opacity duration-150 hover:opacity-85"
                    >
                      <span>View app</span>
                      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>
              </div>
            </div>
          </article>
        ) : (
          <section className="rounded-3xl border border-dashed border-hairline-strong bg-surface/60 px-6 py-14 text-center">
            <h2 className="font-serif text-2xl font-normal text-ink">
              The gallery is ready for its first apps
            </h2>
            <p className="mx-auto mt-2 max-w-md text-base text-ink-secondary">
              Approved Progressive Web Apps and cross-platform tools will appear
              here as soon as they are published.
            </p>
          </section>
        )}
      </section>

      {/* Editorial Picks */}
      {editorialPicks.length > 0 && (
        <section aria-labelledby="editorial-picks-heading" className="space-y-6">
          <div className="flex items-baseline justify-between gap-4 border-b border-hairline pb-4">
            <h2
              id="editorial-picks-heading"
              className="font-serif text-2xl font-normal tracking-[-0.02em] text-ink"
            >
              Editorial picks
            </h2>
            <Link
              href="/browse"
              className="inline-flex items-center gap-1 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink"
            >
              <span>View all apps</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {editorialPicks.map((app) => (
              <AppCard key={app.id} app={app} />
            ))}
          </div>
        </section>
      )}

      {/* Browse by Category: Architectural Index Grid */}
      {activeCategories.length > 0 && (
        <section aria-labelledby="categories-heading" className="space-y-6">
          <div className="flex items-baseline justify-between gap-4 border-b border-hairline pb-4">
            <h2
              id="categories-heading"
              className="font-serif text-2xl font-normal tracking-[-0.02em] text-ink"
            >
              Browse by category
            </h2>
            <Link
              href="/browse"
              className="text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink"
            >
              All {APP_CATEGORIES.length} categories
            </Link>
          </div>

          <div className="grid grid-cols-2 border-t border-l border-hairline sm:grid-cols-3 lg:grid-cols-4">
            {activeCategories.map((category) => (
              <Link
                key={category}
                href={`/browse?category=${category}`}
                className="group flex items-center justify-between gap-3 border-r border-b border-hairline bg-surface px-5 py-4 text-sm transition-colors duration-150 hover:bg-subtle"
              >
                <span className="font-medium text-ink">
                  {CATEGORY_META[category].label}
                </span>
                <span className="text-ink-muted tabular-nums transition-colors duration-150 group-hover:text-ink">
                  {categoryCounts[category]}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Open Source Highlights */}
      {openSourceHighlights.length > 0 && (
        <section aria-labelledby="oss-heading" className="space-y-6">
          <div className="flex items-baseline justify-between gap-4 border-b border-hairline pb-4">
            <h2
              id="oss-heading"
              className="font-serif text-2xl font-normal tracking-[-0.02em] text-ink"
            >
              Open source highlights
            </h2>
            <Link
              href="/browse?oss=1"
              className="inline-flex items-center gap-1 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink"
            >
              <span>All open source</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            {openSourceHighlights.map((app) => (
              <AppCard key={app.id} app={app} />
            ))}
          </div>
        </section>
      )}

      {/* Recently Added */}
      {recentlyAdded.length > 0 && (
        <section aria-labelledby="recent-heading" className="space-y-6">
          <div className="flex items-baseline justify-between gap-4 border-b border-hairline pb-4">
            <h2
              id="recent-heading"
              className="font-serif text-2xl font-normal tracking-[-0.02em] text-ink"
            >
              Recently added
            </h2>
            <Link
              href="/browse?sort=newest"
              className="inline-flex items-center gap-1 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink"
            >
              <span>Browse newest</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {recentlyAdded.map((app) => (
              <AppCard key={app.id} app={app} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
