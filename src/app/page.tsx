import Link from "next/link";
import { ArrowRight, ArrowUpRight, Search, Sparkles, Star } from "lucide-react";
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

  return (
    <div className="space-y-20">
      {/* Editorial Masthead + Quick Search */}
      <section className="space-y-6">
        <div className="space-y-4">
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-ink-muted">
            Today in the Gallery
          </p>
          <h1 className="max-w-3xl font-serif text-4xl leading-[1.08] font-normal tracking-tight text-ink sm:text-6xl">
            Thoughtful software,{" "}
            <span className="italic text-ink-secondary">curated with care.</span>
          </h1>
          <p className="max-w-2xl text-base leading-relaxed text-ink-secondary sm:text-lg">
            An editorial catalog for Progressive Web Apps and cross-platform
            tools. Open source by default, welcoming both indie and commercial
            craft.
          </p>
        </div>

        <form
          action="/browse"
          method="get"
          role="search"
          aria-label="Search the catalog"
          className="flex max-w-xl flex-col gap-2.5 sm:flex-row"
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
              placeholder="Search PWAs, macOS tools, open-source apps…"
              className="h-11 w-full rounded-full border border-hairline-strong bg-surface pr-4 pl-11 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
          </label>
          <button
            type="submit"
            className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-accent px-5 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-85"
          >
            <span>Explore</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </form>
      </section>

      {/* Featured / Editorial Showcase */}
      {appOfTheDay ? (
        <section aria-labelledby="featured-heading" className="space-y-6">
          <div className="flex items-baseline justify-between border-b border-hairline pb-3">
            <h2
              id="featured-heading"
              className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted"
            >
              Editorial Showcase
            </h2>
            <Link
              href="/browse"
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
            >
              <span>View all apps</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>

          {/* App of the Day Hero Card */}
          <article className="gallery-card overflow-hidden rounded-3xl p-7 sm:p-10">
            <div className="grid gap-8 lg:grid-cols-[1.25fr_0.75fr] lg:items-end">
              <div className="space-y-6">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-subtle px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-ink-secondary">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    App of the Day
                  </span>
                  {appOfTheDay.isOpenSource && (
                    <span className="inline-flex items-center rounded-full bg-oss-bg px-3 py-1 text-xs font-medium text-oss-fg">
                      Open Source
                      {appOfTheDay.license ? ` · ${appOfTheDay.license}` : ""}
                    </span>
                  )}
                  <span className="inline-flex items-center rounded-full border border-hairline px-3 py-1 text-xs text-ink-secondary">
                    {PRICING_LABELS[appOfTheDay.pricing]}
                  </span>
                </div>

                <div className="flex items-start gap-5">
                  <AppIcon
                    name={appOfTheDay.name}
                    iconUrl={appOfTheDay.iconUrl}
                    themeColor={appOfTheDay.themeColor}
                    size="lg"
                  />
                  <div className="space-y-2">
                    <h3 className="font-serif text-3xl tracking-tight text-ink sm:text-4xl">
                      <Link
                        href={`/apps/${appOfTheDay.slug}`}
                        className="transition-opacity hover:opacity-80"
                      >
                        {appOfTheDay.name}
                      </Link>
                    </h3>
                    <p className="max-w-xl text-sm leading-relaxed text-ink-secondary sm:text-base">
                      {appOfTheDay.tagline}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {getAvailablePlatformKeys(appOfTheDay).map((platform) => (
                    <Link
                      key={platform}
                      href={`/browse?platform=${platform}`}
                      className="rounded-full border border-hairline bg-canvas px-3 py-1 font-mono text-xs text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink"
                    >
                      {PLATFORM_META[platform].shortLabel}
                    </Link>
                  ))}
                </div>
              </div>

              <div className="flex flex-col justify-between gap-6 rounded-2xl border border-hairline bg-canvas p-6">
                <div className="space-y-2">
                  <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
                    {CATEGORY_META[appOfTheDay.category].label}
                  </p>
                  <p className="line-clamp-3 font-serif text-lg leading-snug italic text-ink">
                    &ldquo;{appOfTheDay.description.split("\n")[0]}&rdquo;
                  </p>
                </div>
                <div className="flex items-center justify-between border-t border-hairline pt-4">
                  <span className="inline-flex items-center gap-1.5 font-mono text-xs text-ink-secondary">
                    <Star
                      className="h-3.5 w-3.5 fill-current text-ink-muted"
                      aria-hidden="true"
                    />
                    {formatRatingSummary(
                      appOfTheDay.ratingAvg,
                      appOfTheDay.ratingCount,
                    )}
                  </span>
                  <Link
                    href={`/apps/${appOfTheDay.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-medium text-accent-foreground transition-opacity hover:opacity-85"
                  >
                    <span>View App</span>
                    <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </div>
          </article>

          {/* Secondary Editorial Highlights */}
          {editorialPicks.length > 0 && (
            <div className="grid gap-5 md:grid-cols-3">
              {editorialPicks.map((app) => (
                <AppCard key={app.id} app={app} />
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="rounded-3xl border border-dashed border-hairline-strong bg-surface/60 px-6 py-14 text-center">
          <p className="font-serif text-2xl text-ink">
            The gallery is ready for its first apps
          </p>
          <p className="mx-auto mt-2 max-w-md text-sm text-ink-secondary">
            Approved Progressive Web Apps and cross-platform tools will appear
            here as soon as they are published.
          </p>
        </section>
      )}

      {/* Quick Category Strip */}
      {activeCategories.length > 0 && (
        <section aria-labelledby="categories-heading" className="space-y-5">
          <div className="flex items-baseline justify-between border-b border-hairline pb-3">
            <h2
              id="categories-heading"
              className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted"
            >
              Browse by Category
            </h2>
            <Link
              href="/browse"
              className="text-xs text-ink-muted transition-colors hover:text-ink"
            >
              All {APP_CATEGORIES.length} categories
            </Link>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {activeCategories.map((category) => (
              <Link
                key={category}
                href={`/browse?category=${category}`}
                className="inline-flex items-center gap-2 rounded-full border border-hairline bg-surface px-4 py-2 text-sm text-ink transition-colors hover:border-hairline-strong hover:bg-subtle"
              >
                <span>{CATEGORY_META[category].label}</span>
                <span className="font-mono text-xs text-ink-muted">
                  {categoryCounts[category]}
                </span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Open Source Highlights Shelf */}
      {openSourceHighlights.length > 0 && (
        <section aria-labelledby="oss-heading" className="space-y-5">
          <div className="flex items-baseline justify-between border-b border-hairline pb-3">
            <div className="space-y-1">
              <h2
                id="oss-heading"
                className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted"
              >
                Open Source Highlights
              </h2>
            </div>
            <Link
              href="/browse?oss=1"
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
            >
              <span>All Open Source</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid gap-5 sm:grid-cols-2">
            {openSourceHighlights.map((app) => (
              <AppCard key={app.id} app={app} />
            ))}
          </div>
        </section>
      )}

      {/* Recently Added / Trending Grid */}
      {recentlyAdded.length > 0 && (
        <section aria-labelledby="recent-heading" className="space-y-5">
          <div className="flex items-baseline justify-between border-b border-hairline pb-3">
            <h2
              id="recent-heading"
              className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted"
            >
              Recently Added
            </h2>
            <Link
              href="/browse?sort=newest"
              className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
            >
              <span>Browse newest</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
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
