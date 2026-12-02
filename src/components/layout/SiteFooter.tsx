import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-hairline">
      <div className="mx-auto flex max-w-6xl flex-col justify-between gap-6 px-5 py-12 sm:flex-row sm:items-center sm:px-8">
        <div className="space-y-1.5">
          <p className="font-serif text-base text-ink">Open App Store</p>
          <p className="text-xs text-ink-muted">
            Curated catalog for Progressive Web Apps &amp; cross-platform
            software. Released under the MIT License.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-ink-secondary">
          <Link href="/" className="transition-colors hover:text-ink">
            Discover
          </Link>
          <Link href="/browse" className="transition-colors hover:text-ink">
            Browse
          </Link>
          <Link href="/submit" className="transition-colors hover:text-ink">
            Submit App
          </Link>
          <a
            href="https://github.com/hakimsjo/open-app-store"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-ink transition-opacity hover:opacity-75"
          >
            <span>Open Source (MIT)</span>
            <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
          </a>
        </div>
      </div>
    </footer>
  );
}
