import Link from "next/link";
import { ArrowUpRight, Star } from "lucide-react";
import {
  CATEGORY_META,
  formatRatingSummary,
  getAvailablePlatformKeys,
  PLATFORM_META,
  PRICING_LABELS,
} from "@/lib/apps";
import type { PublicApp } from "@/types";
import { AppIcon } from "./AppIcon";
import { OwnerStatus } from "./OwnerStatus";

interface AppCardProps {
  app: PublicApp;
}

export function AppCard({ app }: AppCardProps) {
  const platforms = getAvailablePlatformKeys(app);
  const visiblePlatforms = platforms.slice(0, 4);
  const hiddenPlatformCount = platforms.length - visiblePlatforms.length;
  const platformSummary = [
    ...visiblePlatforms.map((platform) => PLATFORM_META[platform].shortLabel),
    ...(hiddenPlatformCount > 0 ? [`+${hiddenPlatformCount}`] : []),
  ].join(" · ");

  return (
    <Link
      href={`/apps/${app.slug}`}
      className="gallery-card group flex h-full flex-col justify-between gap-6 rounded-2xl p-6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <div className="space-y-4">
        <div className="flex items-start justify-between gap-4">
          <AppIcon
            name={app.name}
            iconUrl={app.iconUrl}
            themeColor={app.themeColor}
            size="md"
          />
          <ArrowUpRight
            className="h-4 w-4 shrink-0 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink"
            aria-hidden="true"
          />
        </div>

        <div className="space-y-2">
          <h3 className="font-serif text-2xl leading-snug tracking-[-0.02em] text-ink transition-opacity duration-150 group-hover:opacity-80">
            {app.name}
          </h3>
          <p className="line-clamp-2 text-base leading-relaxed text-ink-secondary">
            {app.tagline}
          </p>
          <OwnerStatus app={app} compact />
        </div>
      </div>

      <div className="space-y-2 border-t border-hairline pt-4 text-sm">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-ink-secondary">
          <span>{CATEGORY_META[app.category].label}</span>
          <span aria-hidden="true" className="text-ink-muted">
            ·
          </span>
          <span>{PRICING_LABELS[app.pricing]}</span>
          {app.isOpenSource && (
            <>
              <span aria-hidden="true" className="text-ink-muted">
                ·
              </span>
              <span className="font-medium text-oss-fg">
                Open Source{app.license ? ` (${app.license})` : ""}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 text-ink-muted">
          <span className="truncate">{platformSummary}</span>
          <span className="inline-flex shrink-0 items-center gap-1 font-medium text-ink-secondary tabular-nums">
            <Star
              className="h-3.5 w-3.5 fill-current text-ink-muted"
              aria-hidden="true"
            />
            {formatRatingSummary(app.ratingAvg, app.ratingCount)}
          </span>
        </div>
      </div>
    </Link>
  );
}
