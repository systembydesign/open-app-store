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
            aria-label="GitHub repository"
            className="inline-flex items-center gap-1.5 font-medium text-ink transition-opacity duration-150 hover:opacity-75"
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-3.5 w-3.5 fill-current"
            >
              <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.56-.29-5.25-1.28-5.25-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.05 11.05 0 0 1 5.79 0c2.21-1.49 3.18-1.18 3.18-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.43-2.69 5.4-5.26 5.69.41.36.78 1.07.78 2.15 0 1.55-.01 2.8-.01 3.18 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
            </svg>
            <span>GitHub</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </footer>
  );
}
