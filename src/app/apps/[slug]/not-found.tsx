import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function AppNotFound() {
  return (
    <div className="mx-auto max-w-xl py-16 text-center">
      <h1 className="font-serif text-[clamp(2.25rem,4.5vw,3.5rem)] leading-[1.06] font-normal tracking-[-0.03em] text-ink">
        App not found
      </h1>
      <p className="mt-4 text-base leading-relaxed text-ink-secondary">
        This listing may have been removed, is still awaiting moderation
        approval, or the link may be incorrect.
      </p>
      <div className="mt-8 flex items-center justify-center">
        <Link
          href="/browse"
          className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-accent-foreground transition-opacity duration-150 hover:opacity-85"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Browse catalog</span>
        </Link>
      </div>
    </div>
  );
}
