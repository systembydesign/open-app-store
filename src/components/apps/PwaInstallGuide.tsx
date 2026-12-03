"use client";

import { useState, useSyncExternalStore } from "react";
import { Monitor, Smartphone } from "lucide-react";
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
    <section aria-labelledby="pwa-install-heading" className="space-y-6">
      <div className="flex flex-col justify-between gap-4 border-b border-hairline pb-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h2
            id="pwa-install-heading"
            className="font-serif text-2xl font-normal tracking-[-0.02em] text-ink"
          >
            Install {appName} from your browser
          </h2>
          <p className="text-sm text-ink-secondary">
            Progressive Web App instructions
            {pwa.offlineCapable ? " · Offline support claimed or inferred from listing data (not tested)" : ""}
          </p>
        </div>

        {/* Connected Segmented Tab Control */}
        <div
          role="tablist"
          aria-label="PWA install instructions by platform"
          className="inline-flex flex-wrap items-center rounded-full border border-hairline bg-subtle p-1"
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
                className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors duration-150 ${
                  isSelected
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{item.label}</span>
                {isDetected && (
                  <span className="text-ink-muted">(this device)</span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div
        role="tabpanel"
        id={`pwa-panel-${activePlatform}`}
        aria-labelledby={`pwa-tab-${activePlatform}`}
        className="gallery-card space-y-6 rounded-3xl p-6 sm:p-8"
      >
        <div className="space-y-1">
          <p className="text-sm font-medium text-ink">{guide.browserLabel}</p>
          <p className="max-w-[62ch] text-base leading-relaxed text-ink-secondary">
            {guide.summary}
          </p>
        </div>

        <ol className="grid divide-y divide-hairline border-t border-hairline md:grid-cols-3 md:divide-x md:divide-y-0">
          {guide.steps.map((step, index) => (
            <li
              key={step.title}
              className="space-y-2 py-5 first:pt-5 md:px-6 md:py-6 md:first:pl-0 md:last:pr-0"
            >
              <div className="flex items-center gap-2.5">
                <span className="text-sm font-medium text-ink-muted tabular-nums">
                  {index + 1}.
                </span>
                <h3 className="text-base font-medium text-ink">{step.title}</h3>
              </div>
              <p className="text-sm leading-relaxed text-ink-secondary">
                {step.description}
              </p>
            </li>
          ))}
        </ol>

        {pwa.installNotes && (
          <p className="border-t border-hairline pt-4 text-sm leading-relaxed text-ink-secondary">
            <span className="font-medium text-ink">Developer note: </span>
            {pwa.installNotes}
          </p>
        )}
      </div>
    </section>
  );
}
