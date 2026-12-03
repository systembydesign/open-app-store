"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type TouchEvent,
} from "react";
import Link from "next/link";
import { ArrowUpRight, ChevronLeft, ChevronRight, Star } from "lucide-react";
import { AppIcon } from "@/components/apps/AppIcon";
import {
  CATEGORY_META,
  formatRatingSummary,
  getAvailablePlatformKeys,
  PLATFORM_META,
  PRICING_LABELS,
} from "@/lib/apps";
import type { AppRecord } from "@/types";

const AUTO_ADVANCE_MS = 7000;
const SWIPE_THRESHOLD_PX = 40;
const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function sanitizeThemeColor(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  return HEX_COLOR_RE.test(trimmed) ? trimmed : null;
}

function getPrimaryHost(app: AppRecord): string | null {
  const candidate =
    app.platforms.pwa?.url ??
    app.platforms.web?.url ??
    app.websiteUrl ??
    Object.values(app.platforms)[0]?.url;

  if (!candidate) {
    return null;
  }

  try {
    return new URL(candidate).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

interface HeroGallerySliderProps {
  apps: AppRecord[];
}

export function HeroGallerySlider({ apps }: HeroGallerySliderProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [imageDimensions, setImageDimensions] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const [isHoverPaused, setIsHoverPaused] = useState(false);
  const [isFocusPaused, setIsFocusPaused] = useState(false);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);

  const containerRef = useRef<HTMLElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const total = apps.length;
  const safeIndex = total > 0 ? activeIndex % total : 0;

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) {
      return;
    }

    const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setPrefersReducedMotion(mediaQuery.matches);
    updatePreference();

    mediaQuery.addEventListener("change", updatePreference);
    return () => mediaQuery.removeEventListener("change", updatePreference);
  }, []);

  useEffect(() => {
    const loadedDimensions = Object.fromEntries(
      Array.from(
        containerRef.current?.querySelectorAll<HTMLImageElement>(
          "img[data-app-id]",
        ) ?? [],
      )
        .filter((image) => image.complete && image.naturalWidth && image.naturalHeight)
        .map((image) => [
          image.dataset.appId,
          { width: image.naturalWidth, height: image.naturalHeight },
        ]),
    ) as Record<string, { width: number; height: number }>;
    if (Object.keys(loadedDimensions).length > 0) {
      setImageDimensions((current) => ({ ...loadedDimensions, ...current }));
    }
  }, [apps]);

  const goToIndex = useCallback(
    (index: number, fromUser: boolean) => {
      if (total <= 1) {
        return;
      }
      const next = ((index % total) + total) % total;
      setActiveIndex(next);
      if (fromUser) {
        setHasInteracted(true);
      }
    },
    [total],
  );

  const goPrevious = useCallback(
    (fromUser = true) => {
      goToIndex(safeIndex - 1, fromUser);
    },
    [goToIndex, safeIndex],
  );

  const goNext = useCallback(
    (fromUser = true) => {
      goToIndex(safeIndex + 1, fromUser);
    },
    [goToIndex, safeIndex],
  );

  useEffect(() => {
    if (
      total <= 1 ||
      prefersReducedMotion ||
      isHoverPaused ||
      isFocusPaused ||
      hasInteracted
    ) {
      return;
    }

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % total);
    }, AUTO_ADVANCE_MS);

    return () => window.clearInterval(timer);
  }, [hasInteracted, isFocusPaused, isHoverPaused, prefersReducedMotion, total]);

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (total <= 1) {
      return;
    }
    if (event.key === "ArrowLeft") {
      event.preventDefault();
      goPrevious(true);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      goNext(true);
    }
  }

  function handleTouchStart(event: TouchEvent<HTMLElement>) {
    if (total <= 1 || event.touches.length !== 1) {
      return;
    }
    const touch = event.touches[0];
    if (!touch) {
      return;
    }
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleTouchEnd(event: TouchEvent<HTMLElement>) {
    if (total <= 1 || !touchStartRef.current || event.changedTouches.length === 0) {
      touchStartRef.current = null;
      return;
    }

    const touch = event.changedTouches[0];
    if (!touch) {
      touchStartRef.current = null;
      return;
    }
    const dx = touch.clientX - touchStartRef.current.x;
    const dy = touch.clientY - touchStartRef.current.y;
    touchStartRef.current = null;

    if (
      Math.abs(dx) >= SWIPE_THRESHOLD_PX &&
      Math.abs(dx) > Math.abs(dy) * 1.2
    ) {
      if (dx < 0) {
        goNext(true);
      } else {
        goPrevious(true);
      }
    }
  }

  if (total === 0) {
    return null;
  }

  return (
    <section
      ref={containerRef}
      aria-roledescription="carousel"
      aria-label="Featured apps gallery"
      onKeyDown={handleKeyDown}
      onMouseEnter={() => setIsHoverPaused(true)}
      onMouseLeave={() => setIsHoverPaused(false)}
      onFocusCapture={() => setIsFocusPaused(true)}
      onBlurCapture={(event) => {
        if (!containerRef.current?.contains(event.relatedTarget as Node | null)) {
          setIsFocusPaused(false);
        }
      }}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="gallery-card overflow-hidden rounded-3xl"
    >
      <div className="overflow-hidden">
        <div
          className="flex transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]"
          style={{ transform: `translate3d(-${safeIndex * 100}%, 0, 0)` }}
        >
          {apps.map((app, index) => {
            const isActive = index === safeIndex;
            const screenshot = app.screenshots[0] ?? null;
            const screenshotDimensions = imageDimensions[app.id];
            const safeThemeColor = sanitizeThemeColor(app.themeColor);
            const primaryHost = getPrimaryHost(app);
            const platforms = getAvailablePlatformKeys(app)
              .map((platform) => PLATFORM_META[platform].shortLabel)
              .join(" · ");

            return (
              <article
                key={app.id}
                role="group"
                aria-roledescription="slide"
                aria-label={`${index + 1} of ${total}: ${app.name}`}
                aria-hidden={!isActive}
                className={`grid w-full shrink-0 transition-opacity duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] lg:grid-cols-[1.18fr_1fr] ${
                  isActive ? "opacity-100" : "opacity-55"
                }`}
              >
                {/* Single-layer visual stage */}
                <Link
                  href={`/apps/${app.slug}`}
                  tabIndex={isActive ? undefined : -1}
                  style={screenshot ? { containerType: "inline-size" } : undefined}
                  className={`group relative flex w-full items-center justify-center overflow-hidden border-b border-hairline lg:border-r lg:border-b-0 ${
                    screenshot
                      ? "self-start"
                      : "min-h-[240px] bg-subtle p-3 sm:min-h-[320px] sm:p-4 lg:min-h-[400px]"
                  }`}
                >
                  {screenshot ? (
                    <div className="relative flex shrink-0 items-center justify-center bg-subtle p-3 sm:p-4">
                      <div
                        className="relative shrink-0 [--frame-inset:1.5rem] sm:[--frame-inset:2rem]"
                        style={{
                          aspectRatio: screenshotDimensions
                            ? `${screenshotDimensions.width}/${screenshotDimensions.height}`
                            : "16 / 10",
                          width: `min(calc(100cqw - var(--frame-inset)), calc(min(60vh, 28rem) * ${
                            screenshotDimensions
                              ? screenshotDimensions.width / screenshotDimensions.height
                              : 1.6
                          }))`,
                        }}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={screenshot}
                          alt={`${app.name} interface preview`}
                          data-app-id={app.id}
                          onLoad={(event) => {
                            const { naturalWidth, naturalHeight } =
                              event.currentTarget;
                            if (!naturalWidth || !naturalHeight) return;
                            setImageDimensions((current) => ({
                              ...current,
                              [app.id]: {
                                width: naturalWidth,
                                height: naturalHeight,
                              },
                            }));
                          }}
                          className="absolute inset-0 h-full w-full object-contain"
                        />
                      </div>
                    </div>
                  ) : (
                    <div
                      className="relative flex h-full w-full flex-col items-center justify-center gap-4 px-8 py-12"
                      style={{
                        backgroundImage: safeThemeColor
                          ? `radial-gradient(circle at 50% 42%, color-mix(in srgb, ${safeThemeColor} 20%, transparent), transparent 68%), linear-gradient(to right, var(--border-hairline) 1px, transparent 1px), linear-gradient(to bottom, var(--border-hairline) 1px, transparent 1px)`
                          : `radial-gradient(circle at 50% 42%, color-mix(in srgb, var(--text-primary) 7%, transparent), transparent 68%), linear-gradient(to right, var(--border-hairline) 1px, transparent 1px), linear-gradient(to bottom, var(--border-hairline) 1px, transparent 1px)`,
                        backgroundSize: "100% 100%, 44px 44px, 44px 44px",
                      }}
                    >
                      <div className="transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.04]">
                        <AppIcon
                          name={app.name}
                          iconUrl={app.iconUrl}
                          themeColor={app.themeColor}
                          size="lg"
                        />
                      </div>
                      {primaryHost && (
                        <span className="text-sm font-medium text-ink-secondary">
                          {primaryHost}
                        </span>
                      )}
                    </div>
                  )}
                </Link>

                {/* Editorial metadata & single primary CTA */}
                <div className="flex flex-col justify-between gap-3 p-6 sm:p-8 lg:gap-3 lg:p-6">
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-muted">
                      <span className="font-medium text-ink">
                        {CATEGORY_META[app.category].label}
                      </span>
                      {app.isOpenSource && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-medium text-oss-fg">
                            Open Source
                            {app.license ? ` (${app.license})` : ""}
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex items-start gap-4">
                      <AppIcon
                        name={app.name}
                        iconUrl={app.iconUrl}
                        themeColor={app.themeColor}
                        size="md"
                      />
                      <div className="min-w-0 space-y-1.5">
                        <h2 className="font-serif text-2xl leading-tight font-normal tracking-[-0.02em] text-ink">
                          <Link
                            href={`/apps/${app.slug}`}
                            tabIndex={isActive ? undefined : -1}
                            className="transition-opacity duration-150 hover:opacity-80"
                          >
                            {app.name}
                          </Link>
                        </h2>
                        <p className="text-base leading-relaxed text-ink-secondary">
                          {app.tagline}
                        </p>
                      </div>
                    </div>

                    <p className="line-clamp-2 max-w-[58ch] text-base leading-relaxed text-ink-secondary">
                      {app.description.split("\n")[0]}
                    </p>
                  </div>

                  <div className="space-y-4 border-t border-hairline pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-ink-muted">
                      <span>
                        {PRICING_LABELS[app.pricing]}
                        {platforms ? ` · ${platforms}` : ""}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-medium text-ink-secondary tabular-nums">
                        <Star
                          className="h-3.5 w-3.5 fill-current text-ink-muted"
                          aria-hidden="true"
                        />
                        {formatRatingSummary(app.ratingAvg, app.ratingCount)}
                      </span>
                    </div>

                    <div>
                      <Link
                        href={`/apps/${app.slug}`}
                        tabIndex={isActive ? undefined : -1}
                        className="inline-flex h-10 items-center gap-1.5 rounded-full bg-accent px-5 text-sm font-medium text-accent-foreground transition-opacity duration-150 hover:opacity-85"
                      >
                        <span>View app</span>
                        <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Gallery Navigation Bar */}
      {total > 1 && (
        <div className="flex items-center justify-between gap-4 border-t border-hairline bg-surface px-6 py-3 sm:px-8">
          <div className="flex items-center gap-4">
            <div
              role="tablist"
              aria-label="Choose a featured app"
              className="flex items-center gap-1.5"
            >
              {apps.map((app, index) => {
                const selected = index === safeIndex;
                return (
                  <button
                    key={app.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    aria-label={`Show ${app.name} (${index + 1} of ${total})`}
                    onClick={() => goToIndex(index, true)}
                    className="group flex h-7 items-center px-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
                  >
                    <span
                      className={`block h-1.5 rounded-full transition-[width,background-color] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                        selected
                          ? "w-7 bg-ink"
                          : "w-2 bg-hairline-strong group-hover:bg-ink-muted"
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            <span
              aria-live="polite"
              className="text-sm text-ink-muted tabular-nums"
            >
              {safeIndex + 1} / {total}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => goPrevious(true)}
              aria-label="Previous featured app"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-hairline-strong bg-surface text-ink transition-colors duration-150 hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => goNext(true)}
              aria-label="Next featured app"
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-hairline-strong bg-surface text-ink transition-colors duration-150 hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
