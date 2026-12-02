import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function AppNotFound() {
  return (
    <div className="mx-auto max-w-xl py-16 text-center">
      <p className="font-mono text-xs uppercase tracking-[0.18em] text-ink-muted">
        404 · Not Found
      </p>
      <h1 className="mt-3 font-serif text-4xl font-normal tracking-tight text-ink">
        App not found
      </h1>
      <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
        This listing may have been removed, is still awaiting moderation
        approval, or the link may be incorrect.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/browse"
          className="inline-flex items-center gap-2 rounded-full bg-accent px-5 py-2.5 text-xs font-medium text-accent-foreground transition-opacity hover:opacity-85"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Browse Catalog</span>
        </Link>
        <Link
          href="/"
          className="inline-flex items-center rounded-full border border-hairline-strong bg-surface px-5 py-2.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
        >
          Back to Discover
        </Link>
      </div>
    </div>
  );
}
