import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export function SiteFooter() {
  return (
    <footer className="mt-24 border-t border-hairline">
      <div className="mx-auto flex max-w-6xl flex-col justify-between gap-6 px-5 py-12 sm:flex-row sm:items-center sm:px-8">
        <div className="space-y-1">
          <p className="font-serif text-base font-medium text-ink">
            Open App Store
          </p>
          <p className="text-sm text-ink-muted">
            Curated catalog for Progressive Web Apps and cross-platform
            software. Released under the GNU AGPL v3.0 License.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-sm text-ink-secondary">
          <Link
            href="/"
            className="transition-colors duration-150 hover:text-ink"
          >
            Discover
          </Link>
          <Link
            href="/browse"
            className="transition-colors duration-150 hover:text-ink"
          >
            Browse
          </Link>
          <Link
            href="/submit"
            className="transition-colors duration-150 hover:text-ink"
          >
            Submit app
          </Link>
          <Link href="/terms" className="transition-colors duration-150 hover:text-ink">Terms</Link>
          <Link href="/privacy" className="transition-colors duration-150 hover:text-ink">Privacy</Link>
          <Link href="/ip-policy" className="transition-colors duration-150 hover:text-ink">IP & takedown</Link>
          <a
            href="https://github.com/systembydesign/open-app-store"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-ink transition-opacity duration-150 hover:opacity-75"
          >
            <span>Open source (AGPL-3.0)</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </footer>
  );
}
