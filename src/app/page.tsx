import Link from "next/link";
import { ArrowUpRight, Globe, Layers, ShieldCheck, Sparkles } from "lucide-react";

const SAMPLE_PLATFORMS = ["PWA", "macOS", "iOS", "Web"];

const EDITORIAL_PILLARS = [
  {
    eyebrow: "01 · Distribution",
    title: "Pure catalog, zero lock-in",
    description:
      "Every listing links directly to installable PWAs, official app stores, or open-source releases — no binary hosting or walled gardens.",
    icon: Globe,
  },
  {
    eyebrow: "02 · Cross-Platform",
    title: "Built for every screen",
    description:
      "Typed platform maps span PWA, iOS, Android, macOS, Windows, Linux, and Web with clear install guidance per environment.",
    icon: Layers,
  },
  {
    eyebrow: "03 · Trust & Curation",
    title: "Reviewed & open-source friendly",
    description:
      "Submissions enter a moderation queue before publication, with first-class badges for verified open-source repositories and licenses.",
    icon: ShieldCheck,
  },
];

export default function DiscoverPage() {
  return (
    <div className="space-y-16">
      {/* Editorial Masthead */}
      <section className="space-y-4">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-ink-muted">
          Today in the Gallery
        </p>
        <h1 className="max-w-3xl font-serif text-4xl leading-[1.08] font-normal tracking-tight text-ink sm:text-6xl">
          Thoughtful software,{" "}
          <span className="italic text-ink-secondary">curated with care.</span>
        </h1>
        <p className="max-w-2xl text-base leading-relaxed text-ink-secondary sm:text-lg">
          An editorial catalog for Progressive Web Apps and cross-platform
          tools. Open source by default, welcoming both indie and commercial
          craft.
        </p>
      </section>

      {/* Featured Sample Hero Card ("App of the Day" scaffolding) */}
      <section aria-labelledby="featured-heading" className="space-y-5">
        <div className="flex items-baseline justify-between border-b border-hairline pb-3">
          <h2
            id="featured-heading"
            className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted"
          >
            Editorial Showcase · Preview
          </h2>
          <span className="text-xs text-ink-muted">
            Live catalog launches in Issue #3
          </span>
        </div>

        <article className="gallery-card overflow-hidden rounded-3xl p-7 sm:p-10">
          <div className="grid gap-8 lg:grid-cols-[1.25fr_0.75fr] lg:items-end">
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-subtle px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-ink-secondary">
                  <Sparkles className="h-3 w-3" aria-hidden="true" />
                  App of the Day
                </span>
                <span className="inline-flex items-center rounded-full bg-oss-bg px-3 py-1 text-xs font-medium text-oss-fg">
                  Open Source · MIT
                </span>
                <span className="inline-flex items-center rounded-full border border-hairline px-3 py-1 text-xs text-ink-secondary">
                  Free
                </span>
              </div>

              <div className="flex items-start gap-5">
                <div
                  aria-hidden="true"
                  className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border border-hairline-strong bg-subtle font-serif text-3xl text-ink"
                >
                  A
                </div>
                <div className="space-y-2">
                  <h3 className="font-serif text-3xl tracking-tight text-ink sm:text-4xl">
                    Atelier Notes
                  </h3>
                  <p className="max-w-xl text-sm leading-relaxed text-ink-secondary sm:text-base">
                    A calm, offline-first markdown notebook that installs
                    instantly as a Progressive Web App and syncs cleanly across
                    desktop and mobile.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {SAMPLE_PLATFORMS.map((platform) => (
                  <span
                    key={platform}
                    className="rounded-full border border-hairline bg-canvas px-3 py-1 font-mono text-xs text-ink-secondary"
                  >
                    {platform}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex flex-col justify-between gap-6 rounded-2xl border border-hairline bg-canvas p-6">
              <div className="space-y-2">
                <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
                  Editorial Note
                </p>
                <p className="font-serif text-lg leading-snug italic text-ink">
                  &ldquo;Sample showcase card demonstrating the Editorial
                  Gallery typography, hairline borders, and surface elevation
                  tokens.&rdquo;
                </p>
              </div>
              <div className="flex items-center justify-between border-t border-hairline pt-4">
                <span className="font-mono text-xs text-ink-muted">
                  design-system · v0.1
                </span>
                <Link
                  href="/browse"
                  className="inline-flex items-center gap-1.5 rounded-full bg-accent px-4 py-2 text-xs font-medium text-accent-foreground transition-opacity hover:opacity-85"
                >
                  <span>Explore Browse</span>
                  <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </div>
          </div>
        </article>
      </section>

      {/* Editorial Pillars / Scaffolding Grid */}
      <section aria-labelledby="pillars-heading" className="space-y-5">
        <div className="flex items-baseline justify-between border-b border-hairline pb-3">
          <h2
            id="pillars-heading"
            className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted"
          >
            Gallery Architecture
          </h2>
          <span className="font-mono text-xs text-ink-muted">
            Firestore · Auth · Storage
          </span>
        </div>

        <div className="grid gap-5 md:grid-cols-3">
          {EDITORIAL_PILLARS.map(({ eyebrow, title, description, icon: Icon }) => (
            <div
              key={eyebrow}
              className="gallery-card flex flex-col justify-between gap-6 rounded-2xl p-6"
            >
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
                    {eyebrow}
                  </span>
                  <Icon
                    className="h-4 w-4 text-ink-muted"
                    aria-hidden="true"
                  />
                </div>
                <h3 className="font-serif text-2xl tracking-tight text-ink">
                  {title}
                </h3>
                <p className="text-sm leading-relaxed text-ink-secondary">
                  {description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
