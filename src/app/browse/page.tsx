import { Suspense } from "react";
import type { Metadata } from "next";
import { BrowseCatalogClient } from "@/components/apps/BrowseCatalogClient";
import { getApprovedApps } from "@/lib/apps/queries";

export const metadata: Metadata = {
  title: "Browse",
  description:
    "Search and filter Progressive Web Apps and cross-platform software by platform, category, pricing, and open-source license.",
};

export default async function BrowsePage() {
  const apps = await getApprovedApps();

  return (
    <div className="space-y-10">
      <section className="space-y-3 border-b border-hairline pb-8">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-ink-muted">
          Catalog Index
        </p>
        <h1 className="font-serif text-4xl font-normal tracking-tight text-ink sm:text-5xl">
          Browse the collection
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary sm:text-base">
          Filter across Progressive Web Apps and native platforms, narrow by
          category or pricing, or explore verified open-source software. Every
          filtered view is linkable.
        </p>
      </section>

      <Suspense
        fallback={
          <div className="rounded-3xl border border-hairline bg-surface p-8 text-sm text-ink-muted">
            Loading catalog…
          </div>
        }
      >
        <BrowseCatalogClient apps={apps} />
      </Suspense>
    </div>
  );
}
