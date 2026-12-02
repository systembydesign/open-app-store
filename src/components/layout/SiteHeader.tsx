"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, Grid2x2, Plus, User } from "lucide-react";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

const NAV_ITEMS = [
  { href: "/", label: "Discover", icon: Compass },
  { href: "/browse", label: "Browse", icon: Grid2x2 },
  { href: "/submit", label: "Submit App", icon: Plus },
];

export function SiteHeader() {
  const pathname = usePathname();

  return (
    <header className="sticky top-0 z-40 border-b border-hairline bg-canvas/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <div className="flex items-center gap-8">
          <Link
            href="/"
            className="group inline-flex items-center gap-2.5 text-ink"
          >
            <span
              aria-hidden="true"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-hairline-strong bg-surface font-serif text-base font-medium tracking-tight transition-transform duration-200 group-hover:scale-[1.03]"
            >
              O
            </span>
            <span className="font-serif text-lg tracking-tight">
              Open App Store
            </span>
          </Link>

          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map(({ href, label }) => {
              const isActive =
                href === "/" ? pathname === "/" : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={isActive ? "page" : undefined}
                  className={`rounded-full px-3.5 py-1.5 text-sm transition-colors ${
                    isActive
                      ? "bg-subtle font-medium text-ink"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <ThemeToggle />
          <button
            type="button"
            disabled
            title="Authentication arrives in Issue #4"
            className="inline-flex h-9 items-center gap-2 rounded-full border border-hairline-strong bg-surface px-4 text-sm font-medium text-ink-secondary opacity-85 transition-colors"
          >
            <User className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign in</span>
          </button>
        </div>
      </div>

      <nav
        aria-label="Mobile"
        className="flex items-center justify-around border-t border-hairline px-3 py-2 md:hidden"
      >
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const isActive =
            href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={isActive ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                isActive ? "bg-subtle text-ink" : "text-ink-secondary"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
