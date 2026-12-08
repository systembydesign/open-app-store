"use client";

import { countLanguages, languageLabel, languagesByUse } from "@/lib/apps/languages";
import { useMemo } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { ChevronDown, RotateCcw, Search, X } from "lucide-react";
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
  type PublicApp,
} from "@/types";
import { AppCard } from "./AppCard";
import { LanguageCombobox } from "./LanguageCombobox";

interface BrowseCatalogClientProps {
  apps: PublicApp[];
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

  const languageCounts = useMemo(() => countLanguages(apps), [apps]);
  const languageOptions = useMemo(() => languagesByUse(languageCounts), [languageCounts]);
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
      {/* Search & Non-Button Selection Controls */}
      <section
        aria-label="Search and filter catalog"
        className="gallery-card space-y-5 rounded-3xl p-5 sm:p-6"
      >
        <div className="grid gap-3 md:grid-cols-[1fr_auto_auto_auto_auto]">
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
              placeholder="Search by name, tagline, platform, or license..."
              className="h-11 w-full rounded-full border border-hairline-strong bg-canvas pr-10 pl-11 text-sm text-ink placeholder:text-ink-muted transition-[border-color] duration-150 focus:border-accent focus:outline-none"
            />
            {filters.q && (
              <button
                type="button"
                onClick={() => updateFilters({ q: "" })}
                aria-label="Clear search query"
                className="absolute right-3 inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-muted transition-colors duration-150 hover:bg-subtle hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </label>

          {/* Platform Select */}
          <label className="relative flex items-center">
            <span className="sr-only">Filter by platform</span>
            <select
              value={filters.platform ?? ""}
              onChange={(event) =>
                updateFilters({
                  platform: (event.target.value || null) as AppPlatformKey | null,
                })
              }
              className="h-11 w-full appearance-none rounded-full border border-hairline-strong bg-canvas pr-9 pl-4 text-sm text-ink transition-[border-color] duration-150 focus:border-accent focus:outline-none md:w-40"
            >
              <option value="">All platforms</option>
              {APP_PLATFORM_KEYS.map((platform) => (
                <option key={platform} value={platform}>
                  {PLATFORM_META[platform].shortLabel}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3.5 h-4 w-4 text-ink-muted"
              aria-hidden="true"
            />
          </label>

          {/* Category Select */}
          <label className="relative flex items-center">
            <span className="sr-only">Filter by category</span>
            <select
              value={filters.category ?? ""}
              onChange={(event) =>
                updateFilters({
                  category: (event.target.value || null) as AppCategory | null,
                })
              }
              className="h-11 w-full appearance-none rounded-full border border-hairline-strong bg-canvas pr-9 pl-4 text-sm text-ink transition-[border-color] duration-150 focus:border-accent focus:outline-none md:w-44"
            >
              <option value="">All categories</option>
              {APP_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {CATEGORY_META[category].label}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3.5 h-4 w-4 text-ink-muted"
              aria-hidden="true"
            />
          </label>

          {/* Language Combobox */}
          <div className="relative flex items-center">
            <div className="w-full md:w-52">
              <LanguageCombobox
                label="Filter by language"
                hideLabel
                placeholder="All languages"
                options={languageOptions}
                optionLabel={(code) => { const count = languageCounts.get(code); return count ? `${languageLabel(code)} · ${count} ${count === 1 ? "app" : "apps"}` : languageLabel(code); }}
                selectedLabel={filters.language ? languageLabel(filters.language) : undefined}
                onSelect={(code) => updateFilters({ language: code })}
                inputClassName="rounded-full pl-4 pr-9"
              />
            </div>
            {filters.language ? (
              <button
                type="button"
                onClick={() => updateFilters({ language: null })}
                aria-label="Clear language filter"
                className="absolute right-3 inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-muted transition-colors duration-150 hover:bg-subtle hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : (
              <ChevronDown className="pointer-events-none absolute right-3.5 h-4 w-4 text-ink-muted" aria-hidden="true" />
            )}
          </div>

          {/* Sort Select */}
          <label className="relative flex items-center">
            <span className="sr-only">Sort apps</span>
            <select
              value={filters.sort}
              onChange={(event) =>
                updateFilters({ sort: event.target.value as AppSortOption })
              }
              className="h-11 w-full appearance-none rounded-full border border-hairline-strong bg-canvas pr-9 pl-4 text-sm text-ink transition-[border-color] duration-150 focus:border-accent focus:outline-none md:w-44"
            >
              {APP_SORT_OPTIONS.map((sortOption) => (
                <option key={sortOption} value={sortOption}>
                  Sort: {SORT_LABELS[sortOption]}
                </option>
              ))}
            </select>
            <ChevronDown
              className="pointer-events-none absolute right-3.5 h-4 w-4 text-ink-muted"
              aria-hidden="true"
            />
          </label>
        </div>

        {/* Connected Pricing Segmented Control + Open Source Switch */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-hairline pt-4">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-sm text-ink-muted">Pricing</span>
              <div
                role="radiogroup"
                aria-label="Filter by pricing"
                className="inline-flex items-center rounded-full border border-hairline bg-canvas p-1"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={filters.pricing === null}
                  onClick={() => updateFilters({ pricing: null })}
                  className={`rounded-full px-3.5 py-1 text-sm font-medium transition-colors duration-150 ${
                    filters.pricing === null
                      ? "bg-surface text-ink shadow-xs"
                      : "text-ink-secondary hover:text-ink"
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
                      role="radio"
                      aria-checked={active}
                      onClick={() =>
                        updateFilters({
                          pricing: (active ? null : pricing) as AppPricing | null,
                        })
                      }
                      className={`rounded-full px-3.5 py-1 text-sm font-medium transition-colors duration-150 ${
                        active
                          ? "bg-surface text-ink shadow-xs"
                          : "text-ink-secondary hover:text-ink"
                      }`}
                    >
                      {PRICING_LABELS[pricing]}
                    </button>
                  );
                })}
              </div>
            </div>

            <span
              aria-hidden="true"
              className="hidden h-5 w-px bg-hairline sm:inline-block"
            />

            <button
              type="button"
              role="switch"
              aria-checked={filters.openSourceOnly}
              onClick={() =>
                updateFilters({ openSourceOnly: !filters.openSourceOnly })
              }
              className="inline-flex items-center gap-2.5 text-sm font-medium text-ink transition-colors duration-150"
            >
              <span
                aria-hidden="true"
                className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-200 ${
                  filters.openSourceOnly
                    ? "border-oss-fg/40 bg-oss-fg"
                    : "border-hairline-strong bg-subtle"
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 rounded-full bg-surface shadow-xs transition-transform duration-200 ${
                    filters.openSourceOnly ? "translate-x-5.5" : "translate-x-1"
                  }`}
                />
              </span>
              <span>Open source only</span>
            </button>
          </div>

          {hasActiveFilters(filters) && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:text-ink"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="tabular-nums">Reset filters ({activeCount})</span>
            </button>
          )}
        </div>
      </section>

      {/* Results Header */}
      <div className="flex items-baseline justify-between gap-4 border-b border-hairline pb-3 text-sm text-ink-muted">
        <p className="tabular-nums">
          Showing {filteredApps.length}{" "}
          {filteredApps.length === 1 ? "app" : "apps"}
        </p>
        <p>Sorted by {SORT_LABELS[filters.sort]}</p>
      </div>

      {/* Results Grid or Empty State */}
      {filteredApps.length > 0 ? (
        <section aria-labelledby="browse-results-heading">
          <h2 id="browse-results-heading" className="sr-only">
            Catalog results
          </h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredApps.map((app) => (
              <AppCard key={app.id} app={app} />
            ))}
          </div>
        </section>
      ) : (
        <div className="rounded-3xl border border-dashed border-hairline-strong bg-surface/60 px-6 py-14 text-center">
          <h2 className="font-serif text-2xl font-normal text-ink">
            No apps match your filters
          </h2>
          <p className="mx-auto mt-2 max-w-md text-base leading-relaxed text-ink-secondary">
            Try clearing a platform or category filter, or broaden your search
            terms to explore the rest of the catalog.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-6 inline-flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-accent-foreground transition-opacity duration-150 hover:opacity-85"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset filters</span>
          </button>
        </div>
      )}
    </div>
  );
}
