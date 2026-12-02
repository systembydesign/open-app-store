"use client";

import { useState, useSyncExternalStore } from "react";
import { ArrowUpRight, Monitor, Smartphone, WifiOff } from "lucide-react";
import {
  detectPwaInstallPlatform,
  PWA_INSTALL_GUIDES,
  PWA_INSTALL_PLATFORMS,
  type PwaInstallPlatform,
} from "@/lib/apps";
import type { PwaPlatformLink } from "@/types";

interface PwaInstallGuideProps {
  appName: string;
  pwa: PwaPlatformLink;
  initialPlatform?: PwaInstallPlatform;
}

const emptySubscribe = () => () => {};

function getClientPlatform(): PwaInstallPlatform {
  if (typeof navigator === "undefined") {
    return "desktop";
  }
  return detectPwaInstallPlatform(
    navigator.userAgent,
    navigator.maxTouchPoints ?? 0,
  );
}

function getPlatformIcon(platform: PwaInstallPlatform) {
  return platform === "desktop" ? Monitor : Smartphone;
}

export function PwaInstallGuide({
  appName,
  pwa,
  initialPlatform = "desktop",
}: PwaInstallGuideProps) {
  const detectedPlatform = useSyncExternalStore(
    emptySubscribe,
    getClientPlatform,
    () => initialPlatform,
  );
  const [selectedPlatform, setSelectedPlatform] =
    useState<PwaInstallPlatform | null>(null);

  const activePlatform = selectedPlatform ?? detectedPlatform;
  const guide = PWA_INSTALL_GUIDES[activePlatform];

  return (
    <section
      aria-labelledby="pwa-install-heading"
      className="gallery-card space-y-6 rounded-3xl p-6 sm:p-8"
    >
      <div className="flex flex-col justify-between gap-4 border-b border-hairline pb-5 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2
              id="pwa-install-heading"
              className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted"
            >
              Install as Progressive Web App
            </h2>
            {pwa.offlineCapable && (
              <span className="inline-flex items-center gap-1 rounded-full bg-oss-bg px-2.5 py-0.5 font-mono text-[11px] font-medium text-oss-fg">
                <WifiOff className="h-3 w-3" aria-hidden="true" />
                Offline Ready
              </span>
            )}
          </div>
          <p className="font-serif text-2xl tracking-tight text-ink">
            Install {appName} directly from your browser
          </p>
        </div>

        <a
          href={pwa.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas px-4 py-2 text-xs font-medium text-ink transition-colors hover:bg-subtle"
        >
          <span>Open Web App</span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </a>
      </div>

      <div
        role="tablist"
        aria-label="PWA install instructions by platform"
        className="flex flex-wrap gap-2"
      >
        {PWA_INSTALL_PLATFORMS.map((platform) => {
          const item = PWA_INSTALL_GUIDES[platform];
          const Icon = getPlatformIcon(platform);
          const isSelected = activePlatform === platform;
          const isDetected = detectedPlatform === platform;

          return (
            <button
              key={platform}
              type="button"
              role="tab"
              id={`pwa-tab-${platform}`}
              aria-selected={isSelected}
              aria-controls={`pwa-panel-${platform}`}
              onClick={() => setSelectedPlatform(platform)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition-colors ${
                isSelected
                  ? "border-accent bg-accent text-accent-foreground"
                  : "border-hairline bg-canvas text-ink-secondary hover:border-hairline-strong hover:text-ink"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{item.label}</span>
              {isDetected && (
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                    isSelected
                      ? "bg-accent-foreground/15 text-accent-foreground"
                      : "bg-subtle text-ink-muted"
                  }`}
                >
                  This device
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`pwa-panel-${activePlatform}`}
        aria-labelledby={`pwa-tab-${activePlatform}`}
        className="space-y-5"
      >
        <div className="space-y-1">
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
            {guide.browserLabel}
          </p>
          <p className="text-sm leading-relaxed text-ink-secondary">
            {guide.summary}
          </p>
        </div>

        <ol className="grid gap-4 md:grid-cols-3">
          {guide.steps.map((step, index) => (
            <li
              key={step.title}
              className="rounded-2xl border border-hairline bg-canvas p-5"
            >
              <div className="mb-3 flex items-center gap-2.5">
                <span className="flex h-6 w-6 items-center justify-center rounded-full border border-hairline-strong bg-surface font-mono text-xs text-ink">
                  {index + 1}
                </span>
                <h3 className="text-sm font-medium text-ink">{step.title}</h3>
              </div>
              <p className="text-xs leading-relaxed text-ink-secondary">
                {step.description}
              </p>
            </li>
          ))}
        </ol>

        {pwa.installNotes && (
          <div className="rounded-2xl border border-hairline bg-subtle/60 px-4 py-3 text-xs leading-relaxed text-ink-secondary">
            <span className="font-mono uppercase tracking-wider text-ink-muted">
              Developer note:{" "}
            </span>
            {pwa.installNotes}
          </div>
        )}
      </div>
    </section>
  );
}
