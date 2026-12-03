"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

interface ScreenshotGalleryProps {
  appName: string;
  screenshots: string[];
}

export function ScreenshotGallery({
  appName,
  screenshots,
}: ScreenshotGalleryProps) {
  const galleryRef = useRef<HTMLElement>(null);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);
  const [imageDimensions, setImageDimensions] = useState<
    Record<number, { width: number; height: number }>
  >({});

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

  useEffect(() => {
    const loadedDimensions = Object.fromEntries(
      Array.from(
        galleryRef.current?.querySelectorAll<HTMLImageElement>(
          "img[data-gallery-index]",
        ) ?? [],
      )
        .filter(
          (image) =>
            image.complete && image.naturalWidth && image.naturalHeight,
        )
        .map((image) => [
          Number(image.dataset.galleryIndex),
          { width: image.naturalWidth, height: image.naturalHeight },
        ]),
    ) as Record<number, { width: number; height: number }>;
    if (Object.keys(loadedDimensions).length > 0) {
      setImageDimensions((current) => ({ ...loadedDimensions, ...current }));
    }
  }, [screenshots]);

  if (screenshots.length === 0) {
    return null;
  }

  return (
    <section
      ref={galleryRef}
      aria-labelledby="screenshots-heading"
      className="space-y-6"
    >
      <div className="flex items-baseline justify-between gap-4 border-b border-hairline pb-4">
        <h2
          id="screenshots-heading"
          className="font-serif text-2xl font-normal tracking-[-0.02em] text-ink"
        >
          Gallery preview
        </h2>
        <span className="text-sm text-ink-muted tabular-nums">
          {screenshots.length}{" "}
          {screenshots.length === 1 ? "screen" : "screens"}
        </span>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        {screenshots.map((src, index) => (
          <button
            key={`${src}-${index}`}
            type="button"
            onClick={() => setLightboxIndex(index)}
            aria-label={`Open ${appName} screenshot ${index + 1} of ${screenshots.length}`}
            style={{ containerType: "inline-size" }}
            className="group relative flex h-fit w-full self-start justify-center rounded-2xl text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <div className="gallery-card relative flex items-center justify-center overflow-hidden rounded-2xl bg-subtle p-3 sm:p-4">
              <div
                className="relative shrink-0 [--frame-inset:1.625rem] sm:[--frame-inset:2.125rem]"
                style={{
                  aspectRatio: imageDimensions[index]
                    ? `${imageDimensions[index].width}/${imageDimensions[index].height}`
                    : "16 / 10",
                  width: `min(calc(100cqw - var(--frame-inset)), calc(min(60vh, 32rem) * ${
                    imageDimensions[index]
                      ? imageDimensions[index].width / imageDimensions[index].height
                      : 1.6
                  }))`,
                }}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={src}
                  alt={`${appName} screenshot ${index + 1}`}
                  data-gallery-index={index}
                  loading={index === 0 ? "eager" : "lazy"}
                  onLoad={(event) => {
                    const { naturalWidth, naturalHeight } = event.currentTarget;
                    if (!naturalWidth || !naturalHeight) return;
                    setImageDimensions((current) => ({
                      ...current,
                      [index]: { width: naturalWidth, height: naturalHeight },
                    }));
                  }}
                  className="absolute inset-0 h-full w-full object-contain"
                />
              </div>
            </div>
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
            <div className="flex items-center justify-between text-sm text-white/85">
              <span className="tabular-nums">
                {appName} · {lightboxIndex + 1} / {screenshots.length}
              </span>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                aria-label="Close screenshot preview"
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white transition-colors duration-150 hover:bg-black/70"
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
                    className="absolute top-1/2 left-3 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white transition-colors duration-150 hover:bg-black/75"
                  >
                    <ChevronLeft className="h-5 w-5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIndex((lightboxIndex + 1) % screenshots.length)
                    }
                    aria-label="Next screenshot"
                    className="absolute top-1/2 right-3 inline-flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/50 text-white transition-colors duration-150 hover:bg-black/75"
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
