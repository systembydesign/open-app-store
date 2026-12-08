import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Search } from "lucide-react";
import { AppCard } from "@/components/apps/AppCard";
import { HeroGallerySlider } from "@/components/apps/HeroGallerySlider";
import { JsonLd } from "@/components/seo/JsonLd";
import { CATEGORY_META, getDiscoverSections } from "@/lib/apps";
import { getApprovedApps } from "@/lib/apps/queries";
import { buildHomeJsonLd } from "@/lib/seo";
import { APP_CATEGORIES } from "@/types";

export const revalidate = 60;

export const metadata: Metadata = {
  alternates: {
    canonical: "/",
  },
};

export default async function DiscoverPage() {
  const apps = await getApprovedApps();
  const {
    heroApps,
    todaysApps,
    openSourceHighlights,
    recentlyAdded,
    categoryCounts,
    totalApps,
  } = getDiscoverSections(apps);

  const activeCategories = APP_CATEGORIES.filter(
    (category) => (categoryCounts[category] ?? 0) > 0,
  );

  return (
    <div className="space-y-20">
      <JsonLd data={buildHomeJsonLd()} />
      {/* Compact Editorial Masthead + Immediate Catalog Entry */}
      <section className="space-y-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <h1 className="font-serif text-[clamp(2.5rem,5.2vw,4rem)] leading-[1.04] font-normal tracking-[-0.03em] text-ink">
              Software for all platforms for every one.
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

        {/* Editorial Hero Gallery Slider (up to 6 apps) */}
        {heroApps.length > 0 ? (
          <HeroGallerySlider apps={heroApps} />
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

      {/* Today's Apps */}
      {todaysApps.length > 0 && (
        <section aria-labelledby="todays-apps-heading" className="space-y-6">
          <div className="flex items-baseline justify-between gap-4 border-b border-hairline pb-4">
            <h2
              id="todays-apps-heading"
              className="font-serif text-2xl font-normal tracking-[-0.02em] text-ink"
            >
              Today&apos;s apps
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
            {todaysApps.map((app) => (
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

          <div className="border-t border-l border-hairline">
            <Link
              href="/browse"
              className="group flex items-center justify-between gap-3 border-r border-b border-hairline bg-subtle/60 px-5 py-4 text-sm transition-colors duration-150 hover:bg-subtle"
            >
              <span className="font-medium text-ink">All apps</span>
              <span className="font-medium text-ink tabular-nums">
                {totalApps.toLocaleString("en-US")}
              </span>
            </Link>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4">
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
                    {(categoryCounts[category] ?? 0).toLocaleString("en-US")}
                  </span>
                </Link>
              ))}
            </div>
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
