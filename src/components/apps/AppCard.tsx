import Link from "next/link";
import { ArrowUpRight, Star } from "lucide-react";
import {
  CATEGORY_META,
  formatRatingSummary,
  getAvailablePlatformKeys,
  PLATFORM_META,
  PRICING_LABELS,
} from "@/lib/apps";
import type { AppRecord } from "@/types";
import { AppIcon } from "./AppIcon";

interface AppCardProps {
  app: AppRecord;
}

export function AppCard({ app }: AppCardProps) {
  const platforms = getAvailablePlatformKeys(app);
  const visiblePlatforms = platforms.slice(0, 4);
  const hiddenPlatformCount = platforms.length - visiblePlatforms.length;

  return (
    <Link
      href={`/apps/${app.slug}`}
      className="gallery-card group flex h-full flex-col justify-between gap-5 rounded-2xl p-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <AppIcon
            name={app.name}
            iconUrl={app.iconUrl}
            themeColor={app.themeColor}
            size="md"
          />

          <div className="flex flex-wrap items-center justify-end gap-1.5">
            {app.isOpenSource && (
              <span className="inline-flex items-center rounded-full bg-oss-bg px-2.5 py-0.5 text-[11px] font-medium text-oss-fg">
                Open Source
                {app.license ? ` · ${app.license}` : ""}
              </span>
            )}
            <span className="inline-flex items-center rounded-full border border-hairline px-2.5 py-0.5 text-[11px] text-ink-secondary">
              {PRICING_LABELS[app.pricing]}
            </span>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-serif text-2xl tracking-tight text-ink transition-opacity group-hover:opacity-80">
              {app.name}
            </h3>
            <ArrowUpRight
              className="h-4 w-4 shrink-0 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink"
              aria-hidden="true"
            />
          </div>
          <p className="line-clamp-2 text-sm leading-relaxed text-ink-secondary">
            {app.tagline}
          </p>
        </div>
      </div>

      <div className="space-y-3 border-t border-hairline pt-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {visiblePlatforms.map((platform) => (
            <span
              key={platform}
              className="rounded-full border border-hairline bg-canvas px-2.5 py-0.5 font-mono text-[11px] text-ink-secondary"
            >
              {PLATFORM_META[platform].shortLabel}
            </span>
          ))}
          {hiddenPlatformCount > 0 && (
            <span className="rounded-full border border-hairline bg-canvas px-2 py-0.5 font-mono text-[11px] text-ink-muted">
              +{hiddenPlatformCount}
            </span>
          )}
        </div>

        <div className="flex items-center justify-between text-xs text-ink-muted">
          <span>{CATEGORY_META[app.category].label}</span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-ink-secondary">
            <Star
              className="h-3 w-3 fill-current text-ink-muted"
              aria-hidden="true"
            />
            {formatRatingSummary(app.ratingAvg, app.ratingCount)}
          </span>
        </div>
      </div>
    </Link>
  );
}
