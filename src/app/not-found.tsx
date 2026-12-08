import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl py-16 text-center">
      <p className="text-sm font-medium tracking-wide text-ink-muted">404</p>
      <h1 className="mt-3 font-serif text-[clamp(2.25rem,4.5vw,3.5rem)] leading-[1.06] font-normal tracking-[-0.03em] text-ink">
        Page not found
      </h1>
      <p className="mt-4 text-base leading-relaxed text-ink-secondary">
        The page you are looking for does not exist, may have been moved, or the
        link may be incorrect.
      </p>
      <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-accent-foreground transition-opacity duration-150 hover:opacity-85"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to discover</span>
        </Link>
        <Link
          href="/browse"
          className="inline-flex h-10 items-center gap-2 rounded-full border border-hairline-strong bg-surface px-5 text-sm font-medium text-ink transition-colors duration-150 hover:bg-subtle"
        >
          <Compass className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Browse catalog</span>
        </Link>
      </div>
    </div>
  );
}
