import {
  ArrowUpRight,
  Download,
  Globe,
  Laptop,
  Monitor,
  Smartphone,
  Terminal,
} from "lucide-react";
import { getAvailablePlatformKeys, PLATFORM_META } from "@/lib/apps";
import type { AppPlatformKey, AppRecord } from "@/types";

interface PlatformActionBarProps {
  app: AppRecord;
}

function getPlatformIcon(key: AppPlatformKey) {
  switch (key) {
    case "pwa":
    case "web":
      return Globe;
    case "ios":
    case "android":
      return Smartphone;
    case "macos":
      return Laptop;
    case "windows":
      return Monitor;
    case "linux":
      return Terminal;
  }
}

export function PlatformActionBar({ app }: PlatformActionBarProps) {
  const availablePlatforms = getAvailablePlatformKeys(app);
  const pwaLink = app.platforms.pwa;
  const primaryPlatformKey = pwaLink ? "pwa" : availablePlatforms[0];
  const primaryLink = primaryPlatformKey
    ? app.platforms[primaryPlatformKey]
    : undefined;

  return (
    <section aria-labelledby="platforms-heading" className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-hairline pb-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h2
            id="platforms-heading"
            className="font-serif text-2xl font-normal tracking-[-0.02em] text-ink"
          >
            Available platforms
          </h2>
          <p className="text-sm text-ink-secondary">
            External app pages and official links. No binaries are hosted here.
          </p>
        </div>

        {primaryLink && primaryPlatformKey && (
          <a
            href={primaryLink.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-accent-foreground transition-opacity duration-150 hover:opacity-85"
          >
            <span>
              {primaryPlatformKey === "pwa"
                ? "Open Web App"
                : primaryLink.label ||
                  PLATFORM_META[primaryPlatformKey].defaultActionLabel}
            </span>
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </a>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {availablePlatforms.map((key) => {
          const link = app.platforms[key];
          if (!link) return null;
          const meta = PLATFORM_META[key];
          const Icon = getPlatformIcon(key);
          const isPwa = key === "pwa";

          return (
            <a
              key={key}
              href={link.url}
              target="_blank"
              rel="noopener noreferrer"
              className="gallery-card group flex items-start justify-between gap-3 rounded-2xl p-4"
            >
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-hairline bg-subtle text-ink">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="text-base font-medium text-ink">
                      {meta.shortLabel}
                    </span>
                    {isPwa && app.platforms.pwa?.offlineCapable && (
                      <span className="text-sm font-medium text-oss-fg">
                        · Offline support listed (not tested)
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-ink-secondary">
                    {link.label || meta.defaultActionLabel}
                  </p>
                  {link.minVersion && (
                    <p className="text-sm text-ink-muted tabular-nums">
                      {link.minVersion}
                    </p>
                  )}
                </div>
              </div>

              {isPwa || key === "web" || link.label === "View on F-Droid" ? (
                <ArrowUpRight
                  className="mt-1 h-4 w-4 shrink-0 text-ink-muted transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink"
                  aria-hidden="true"
                />
              ) : (
                <Download
                  className="mt-1 h-4 w-4 shrink-0 text-ink-muted transition-transform duration-200 group-hover:translate-y-0.5 group-hover:text-ink"
                  aria-hidden="true"
                />
              )}
            </a>
          );
        })}
      </div>
    </section>
  );
}
