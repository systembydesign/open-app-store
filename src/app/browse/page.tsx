import type { Metadata } from "next";
import Link from "next/link";
import { APP_CATEGORIES, APP_PLATFORM_KEYS } from "@/types";

export const metadata: Metadata = {
  title: "Browse",
};

export default function BrowsePage() {
  return (
    <div className="space-y-12">
      <section className="space-y-3 border-b border-hairline pb-8">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-ink-muted">
          Catalog Index
        </p>
        <h1 className="font-serif text-4xl font-normal tracking-tight text-ink sm:text-5xl">
          Browse the collection
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary sm:text-base">
          Full search, category shelves, platform filters, and open-source
          filtering will connect directly to Firestore in Issue #3.
        </p>
      </section>

      <section className="grid gap-6 md:grid-cols-2">
        <div className="gallery-card space-y-4 rounded-2xl p-6">
          <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted">
            Supported Platforms
          </h2>
          <div className="flex flex-wrap gap-2">
            {APP_PLATFORM_KEYS.map((platform) => (
              <span
                key={platform}
                className="rounded-full border border-hairline bg-canvas px-3 py-1 font-mono text-xs uppercase text-ink-secondary"
              >
                {platform}
              </span>
            ))}
          </div>
        </div>

        <div className="gallery-card space-y-4 rounded-2xl p-6">
          <h2 className="font-mono text-xs uppercase tracking-[0.16em] text-ink-muted">
            Editorial Categories
          </h2>
          <div className="flex flex-wrap gap-2">
            {APP_CATEGORIES.map((category) => (
              <span
                key={category}
                className="rounded-full border border-hairline bg-canvas px-3 py-1 text-xs capitalize text-ink-secondary"
              >
                {category.replace("-", " ")}
              </span>
            ))}
          </div>
        </div>
      </section>

      <div className="rounded-2xl border border-dashed border-hairline-strong p-8 text-center">
        <p className="font-serif text-xl text-ink">No published apps yet</p>
        <p className="mt-2 text-sm text-ink-secondary">
          Once the catalog is seeded and storefront queries are wired in Issue
          #3, approved apps will appear here.
        </p>
        <Link
          href="/"
          className="mt-5 inline-flex items-center rounded-full bg-accent px-4 py-2 text-xs font-medium text-accent-foreground transition-opacity hover:opacity-85"
        >
          Back to Discover
        </Link>
      </div>
    </div>
  );
}
