"use client";

import { useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { RotateCcw, Search, SlidersHorizontal, X } from "lucide-react";
import {
  APP_SORT_OPTIONS,
  CATEGORY_META,
  countActiveFilters,
  DEFAULT_APP_FILTER_STATE,
  filterAndSortApps,
  hasActiveFilters,
  parseAppFilterParams,
  PLATFORM_META,
  PRICING_LABELS,
  serializeAppFilterParams,
  SORT_LABELS,
  type AppFilterState,
  type AppSortOption,
} from "@/lib/apps";
import {
  APP_CATEGORIES,
  APP_PLATFORM_KEYS,
  APP_PRICING_OPTIONS,
  type AppCategory,
  type AppPlatformKey,
  type AppPricing,
  type AppRecord,
} from "@/types";
import { AppCard } from "./AppCard";

interface BrowseCatalogClientProps {
  apps: AppRecord[];
}

export function BrowseCatalogClient({ apps }: BrowseCatalogClientProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const filters = useMemo(
    () => parseAppFilterParams(searchParams),
    [searchParams],
  );

  const filteredApps = useMemo(
    () => filterAndSortApps(apps, filters),
    [apps, filters],
  );

  const activeCount = countActiveFilters(filters);

  function updateFilters(patch: Partial<AppFilterState>) {
    const next: AppFilterState = {
      ...filters,
      ...patch,
    };
    const nextParams = serializeAppFilterParams(next);
    const queryString = nextParams.toString();
    router.replace(queryString ? `${pathname}?${queryString}` : pathname, {
      scroll: false,
    });
  }

  function resetFilters() {
    const nextParams = serializeAppFilterParams({
      ...DEFAULT_APP_FILTER_STATE,
      sort: filters.sort,
    });
    const queryString = nextParams.toString();
    router.replace(queryString ? `${pathname}?${queryString}` : pathname, {
      scroll: false,
    });
  }

  return (
    <div className="space-y-8">
      {/* Search & Filter Controls */}
      <section
        aria-label="Search and filter catalog"
        className="gallery-card space-y-5 rounded-3xl p-5 sm:p-6"
      >
        <div className="grid gap-3 md:grid-cols-[1fr_auto_auto]">
          {/* Search Input */}
          <label className="relative flex items-center">
            <span className="sr-only">Search apps</span>
            <Search
              className="pointer-events-none absolute left-4 h-4 w-4 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filters.q}
              onChange={(event) => updateFilters({ q: event.target.value })}
              placeholder="Search by name, tagline, platform, or license…"
              className="h-11 w-full rounded-full border border-hairline-strong bg-canvas pr-10 pl-11 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
            {filters.q && (
              <button
                type="button"
                onClick={() => updateFilters({ q: "" })}
                aria-label="Clear search query"
                className="absolute right-3 inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-muted hover:bg-subtle hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </label>

          {/* Category Select */}
          <label className="flex items-center">
            <span className="sr-only">Filter by category</span>
            <select
              value={filters.category ?? ""}
              onChange={(event) =>
                updateFilters({
                  category: (event.target.value || null) as AppCategory | null,
                })
              }
              className="h-11 w-full rounded-full border border-hairline-strong bg-canvas px-4 text-sm text-ink focus:border-accent focus:outline-none md:w-48"
            >
              <option value="">All Categories</option>
              {APP_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {CATEGORY_META[category].label}
                </option>
              ))}
            </select>
          </label>

          {/* Sort Select */}
          <label className="flex items-center">
            <span className="sr-only">Sort apps</span>
            <select
              value={filters.sort}
              onChange={(event) =>
                updateFilters({ sort: event.target.value as AppSortOption })
              }
              className="h-11 w-full rounded-full border border-hairline-strong bg-canvas px-4 text-sm text-ink focus:border-accent focus:outline-none md:w-40"
            >
              {APP_SORT_OPTIONS.map((sortOption) => (
                <option key={sortOption} value={sortOption}>
                  Sort: {SORT_LABELS[sortOption]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {/* Platform Filter Pills */}
        <div className="space-y-3 border-t border-hairline pt-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
              <SlidersHorizontal className="h-3 w-3" aria-hidden="true" />
              Platform
            </span>
            <button
              type="button"
              onClick={() => updateFilters({ platform: null })}
              aria-pressed={filters.platform === null}
              className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                filters.platform === null
                  ? "border-accent bg-accent text-accent-foreground"
                  : "border-hairline bg-canvas text-ink-secondary hover:border-hairline-strong hover:text-ink"
              }`}
            >
              All
            </button>
            {APP_PLATFORM_KEYS.map((platform) => {
              const active = filters.platform === platform;
              return (
                <button
                  key={platform}
                  type="button"
                  onClick={() =>
                    updateFilters({
                      platform: (active ? null : platform) as AppPlatformKey | null,
                    })
                  }
                  aria-pressed={active}
                  className={`rounded-full border px-3 py-1 font-mono text-xs transition-colors ${
                    active
                      ? "border-accent bg-accent text-accent-foreground"
                      : "border-hairline bg-canvas text-ink-secondary hover:border-hairline-strong hover:text-ink"
                  }`}
                >
                  {PLATFORM_META[platform].shortLabel}
                </button>
              );
            })}
          </div>

          {/* Pricing + Open Source Row */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
                Pricing
              </span>
              <button
                type="button"
                onClick={() => updateFilters({ pricing: null })}
                aria-pressed={filters.pricing === null}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  filters.pricing === null
                    ? "border-accent bg-accent text-accent-foreground"
                    : "border-hairline bg-canvas text-ink-secondary hover:border-hairline-strong hover:text-ink"
                }`}
              >
                Any
              </button>
              {APP_PRICING_OPTIONS.map((pricing) => {
                const active = filters.pricing === pricing;
                return (
                  <button
                    key={pricing}
                    type="button"
                    onClick={() =>
                      updateFilters({
                        pricing: (active ? null : pricing) as AppPricing | null,
                      })
                    }
                    aria-pressed={active}
                    className={`rounded-full border px-3 py-1 text-xs transition-colors ${
                      active
                        ? "border-accent bg-accent text-accent-foreground"
                        : "border-hairline bg-canvas text-ink-secondary hover:border-hairline-strong hover:text-ink"
                    }`}
                  >
                    {PRICING_LABELS[pricing]}
                  </button>
                );
              })}

              <span
                aria-hidden="true"
                className="mx-1 hidden h-4 w-px bg-hairline sm:inline-block"
              />

              <button
                type="button"
                onClick={() =>
                  updateFilters({ openSourceOnly: !filters.openSourceOnly })
                }
                aria-pressed={filters.openSourceOnly}
                className={`rounded-full border px-3.5 py-1 text-xs font-medium transition-colors ${
                  filters.openSourceOnly
                    ? "border-oss-fg/30 bg-oss-bg text-oss-fg"
                    : "border-hairline bg-canvas text-ink-secondary hover:border-hairline-strong hover:text-ink"
                }`}
              >
                Open Source Only
              </button>
            </div>

            {hasActiveFilters(filters) && (
              <button
                type="button"
                onClick={resetFilters}
                className="inline-flex items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas px-3.5 py-1 text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle hover:text-ink"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset filters ({activeCount})</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Results Header */}
      <div className="flex items-baseline justify-between border-b border-hairline pb-3">
        <p className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted">
          Showing {filteredApps.length}{" "}
          {filteredApps.length === 1 ? "app" : "apps"}
        </p>
        <p className="font-mono text-xs text-ink-muted">
          Sorted by {SORT_LABELS[filters.sort]}
        </p>
      </div>

      {/* Results Grid or Empty State */}
      {filteredApps.length > 0 ? (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {filteredApps.map((app) => (
            <AppCard key={app.id} app={app} />
          ))}
        </div>
      ) : (
        <div className="rounded-3xl border border-dashed border-hairline-strong bg-surface/60 px-6 py-14 text-center">
          <p className="font-serif text-2xl text-ink">No apps match your filters</p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-secondary">
            Try clearing a platform or category filter, or broaden your search
            terms to explore the rest of the catalog.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-6 inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-xs font-medium text-accent-foreground transition-opacity hover:opacity-85"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset filters</span>
          </button>
        </div>
      )}
    </div>
  );
}
