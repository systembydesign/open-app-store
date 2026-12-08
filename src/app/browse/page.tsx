import { Suspense } from "react";
import type { Metadata } from "next";
import { BrowseCatalogClient } from "@/components/apps/BrowseCatalogClient";
import { buildBrowseMetadata, parseAppFilterParams } from "@/lib/apps";
import { getApprovedApps } from "@/lib/apps/queries";

export const revalidate = 60;

type BrowseSearchParams = Record<string, string | string[] | undefined>;

interface BrowsePageProps {
  searchParams: Promise<BrowseSearchParams>;
}

export async function generateMetadata({
  searchParams,
}: BrowsePageProps): Promise<Metadata> {
  const resolvedSearchParams = await searchParams;
  const filters = parseAppFilterParams(resolvedSearchParams);
  return buildBrowseMetadata(filters);
}

export default async function BrowsePage({ searchParams }: BrowsePageProps) {
  await searchParams;
  const apps = await getApprovedApps();

  return (
    <div className="space-y-10">
      <section className="space-y-3 border-b border-hairline pb-8">
        <h1 className="font-serif text-[clamp(2.25rem,4.5vw,3.5rem)] leading-[1.06] font-normal tracking-[-0.03em] text-ink">
          Browse the collection
        </h1>
        <p className="max-w-[60ch] text-base leading-relaxed text-ink-secondary">
          Filter Progressive Web Apps and native tools by platform, category,
          pricing, or open-source license. Every filtered view is linkable.
        </p>
      </section>

      <Suspense
        fallback={
          <div className="rounded-3xl border border-hairline bg-surface p-8 text-sm text-ink-muted">
            Loading catalog...
          </div>
        }
      >
        <BrowseCatalogClient apps={apps} />
      </Suspense>
    </div>
  );
}
