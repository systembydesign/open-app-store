"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Expand, X } from "lucide-react";

interface ScreenshotGalleryProps {
  appName: string;
  screenshots: string[];
}

export function ScreenshotGallery({
  appName,
  screenshots,
}: ScreenshotGalleryProps) {
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  useEffect(() => {
    if (lightboxIndex === null) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setLightboxIndex(null);
      } else if (event.key === "ArrowRight") {
        setLightboxIndex((current) =>
          current === null ? null : (current + 1) % screenshots.length,
        );
      } else if (event.key === "ArrowLeft") {
        setLightboxIndex((current) =>
          current === null
            ? null
            : (current - 1 + screenshots.length) % screenshots.length,
        );
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [lightboxIndex, screenshots.length]);

  if (screenshots.length === 0) {
    return null;
  }

  return (
    <section aria-labelledby="screenshots-heading" className="space-y-4">
      <div className="flex items-baseline justify-between border-b border-hairline pb-3">
        <h2
          id="screenshots-heading"
          className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted"
        >
          Gallery Preview
        </h2>
        <span className="font-mono text-xs text-ink-muted">
          {screenshots.length}{" "}
          {screenshots.length === 1 ? "screen" : "screens"}
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {screenshots.map((src, index) => (
          <button
            key={`${src}-${index}`}
            type="button"
            onClick={() => setLightboxIndex(index)}
            aria-label={`Open ${appName} screenshot ${index + 1} of ${screenshots.length}`}
            className="gallery-card group relative overflow-hidden rounded-2xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <div className="aspect-[16/10] w-full overflow-hidden bg-subtle">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={`${appName} screenshot ${index + 1}`}
                loading={index === 0 ? "eager" : "lazy"}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.015]"
              />
            </div>
            <span className="pointer-events-none absolute right-3 bottom-3 inline-flex items-center gap-1 rounded-full border border-hairline-strong bg-surface/90 px-2.5 py-1 font-mono text-[11px] text-ink opacity-0 backdrop-blur-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              <Expand className="h-3 w-3" aria-hidden="true" />
              Expand
            </span>
          </button>
        ))}
      </div>

      {lightboxIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`${appName} screenshot lightbox`}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm sm:p-8"
          onClick={() => setLightboxIndex(null)}
        >
          <div
            className="relative flex max-h-[90vh] w-full max-w-5xl flex-col gap-3"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between text-xs text-white/80">
              <span className="font-mono">
                {appName} · {lightboxIndex + 1} / {screenshots.length}
              </span>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                aria-label="Close screenshot preview"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white transition-colors hover:bg-black/70"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-black/40">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={screenshots[lightboxIndex]}
                alt={`${appName} screenshot ${lightboxIndex + 1}`}
                className="max-h-[76vh] w-full object-contain"
              />

              {screenshots.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIndex(
                        (lightboxIndex - 1 + screenshots.length) %
                          screenshots.length,
                      )
                    }
                    aria-label="Previous screenshot"
                    className="absolute top-1/2 left-3 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white transition-colors hover:bg-black/75"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIndex((lightboxIndex + 1) % screenshots.length)
                    }
                    aria-label="Next screenshot"
                    className="absolute top-1/2 right-3 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white transition-colors hover:bg-black/75"
                  >
                    <ChevronRight className="h-5 w-5" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
