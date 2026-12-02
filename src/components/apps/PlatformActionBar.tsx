import {
  ArrowUpRight,
  Download,
  Globe,
  Laptop,
  Monitor,
  Smartphone,
  Terminal,
  WifiOff,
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
    <section
      aria-labelledby="platforms-heading"
      className="gallery-card space-y-6 rounded-3xl p-6 sm:p-8"
    >
      <div className="flex flex-col justify-between gap-4 border-b border-hairline pb-5 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <h2
            id="platforms-heading"
            className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted"
          >
            Available Platforms
          </h2>
          <p className="text-sm text-ink-secondary">
            Direct official links — no repackaged binaries or third-party
            wrappers.
          </p>
        </div>

        {primaryLink && primaryPlatformKey && (
          <a
            href={primaryLink.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-accent px-5 py-2.5 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-85"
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

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
              className={`group flex items-start justify-between gap-3 rounded-2xl border p-4 transition-colors ${
                isPwa
                  ? "border-hairline-strong bg-subtle/60 hover:bg-subtle"
                  : "border-hairline bg-canvas hover:border-hairline-strong hover:bg-subtle/40"
              }`}
            >
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-hairline bg-surface text-ink">
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-medium text-ink">
                      {meta.shortLabel}
                    </span>
                    {isPwa && app.platforms.pwa?.offlineCapable && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-oss-bg px-2 py-0.5 font-mono text-[10px] font-medium text-oss-fg">
                        <WifiOff className="h-2.5 w-2.5" aria-hidden="true" />
                        Offline
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-ink-secondary">
                    {link.label || meta.defaultActionLabel}
                  </p>
                  {link.minVersion && (
                    <p className="font-mono text-[11px] text-ink-muted">
                      {link.minVersion}
                    </p>
                  )}
                </div>
              </div>

              {isPwa || key === "web" ? (
                <ArrowUpRight
                  className="mt-1 h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink"
                  aria-hidden="true"
                />
              ) : (
                <Download
                  className="mt-1 h-4 w-4 shrink-0 text-ink-muted transition-transform group-hover:translate-y-0.5 group-hover:text-ink"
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
