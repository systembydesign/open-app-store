"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bookmark,
  ChevronDown,
  Compass,
  FileText,
  Grid2x2,
  Layers,
  LogOut,
  Plus,
  ShieldCheck,
  User,
} from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { getUserInitials, resolveUserDisplayName } from "@/lib/auth";

const NAV_ITEMS = [
  { href: "/", label: "Discover", icon: Compass },
  { href: "/browse", label: "Browse", icon: Grid2x2 },
  { href: "/developer", label: "Developer", icon: Layers },
  { href: "/developer/submit", label: "Submit app", icon: Plus },
  { href: "/terms", label: "Policies", icon: FileText },
];

function isNavItemActive(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/";
  }
  if (href === "/developer") {
    return pathname === "/developer";
  }
  if (href === "/developer/submit") {
    return (
      pathname.startsWith("/developer/submit") || pathname.startsWith("/submit")
    );
  }
  return pathname.startsWith(href);
}

export function SiteHeader() {
  const pathname = usePathname();
  const { user, loading, isAdmin, openAuthModal, signOut } = useAuth();
  const [menuOpenPath, setMenuOpenPath] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const menuOpen = menuOpenPath === pathname;
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleScroll() {
      setScrolled(window.scrollY > 8);
    }
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }

    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpenPath(null);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMenuOpenPath(null);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen]);

  const displayName = user ? resolveUserDisplayName(user) : "";

  return (
    <header
      className={`sticky top-0 z-40 transition-[border-color] duration-200 ${
        scrolled
          ? "border-b border-hairline bg-canvas/92 backdrop-blur-md"
          : "border-b border-transparent bg-canvas"
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-8">
        <div className="flex min-w-0 items-center gap-8">
          <Link
            href="/"
            className="group inline-flex min-w-0 shrink-0 items-center gap-2 text-ink sm:gap-2.5"
          >
            <span
              aria-hidden="true"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent text-accent-foreground transition-transform duration-200 group-hover:scale-[1.03] sm:h-8 sm:w-8"
            >
              <svg
                viewBox="0 0 32 32"
                className="h-5 w-5 sm:h-5.5 sm:w-5.5"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="16"
                  cy="16"
                  r="9.25"
                  stroke="currentColor"
                  strokeWidth="3"
                />
                <rect
                  x="13.5"
                  y="13.5"
                  width="5"
                  height="5"
                  rx="1.25"
                  fill="currentColor"
                />
              </svg>
            </span>
            <span className="truncate font-serif text-base font-medium tracking-[-0.025em] whitespace-nowrap sm:text-xl">
              Open App Store
            </span>
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-6 md:flex"
          >
            {NAV_ITEMS.map(({ href, label }) => {
              const isActive = isNavItemActive(pathname, href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative py-1 text-sm whitespace-nowrap transition-colors duration-150 ${
                    isActive
                      ? "font-medium text-ink after:absolute after:right-0 after:bottom-0 after:left-0 after:h-[1.5px] after:bg-ink"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  {label}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <ThemeToggle />

          {loading ? (
            <div
              aria-hidden="true"
              className="h-9 w-24 animate-pulse rounded-full border border-hairline bg-subtle"
            />
          ) : user ? (
            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() =>
                  setMenuOpenPath((prev) =>
                    prev === pathname ? null : pathname,
                  )
                }
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="inline-flex h-9 items-center gap-2 rounded-full border border-hairline-strong bg-surface pr-3 pl-1.5 text-sm font-medium text-ink transition-colors duration-150 hover:bg-subtle"
              >
                <span
                  aria-hidden="true"
                  className="flex h-6 w-6 items-center justify-center rounded-full bg-accent text-sm font-medium text-accent-foreground"
                >
                  {getUserInitials(displayName).charAt(0)}
                </span>
                <span className="hidden max-w-[120px] truncate sm:inline">
                  {displayName}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-ink-muted transition-transform duration-150 ${
                    menuOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  aria-label="Account menu"
                  className="absolute right-0 z-50 mt-2 w-60 rounded-2xl border border-hairline-strong bg-surface p-2 shadow-xl"
                >
                  <div className="border-b border-hairline px-3 py-2.5">
                    <p className="truncate text-sm font-medium text-ink">
                      {displayName}
                    </p>
                    {user.email && (
                      <p className="truncate text-sm text-ink-muted">
                        {user.email}
                      </p>
                    )}
                  </div>

                  <div className="space-y-0.5 py-1.5">
                    <Link
                      href="/developer"
                      role="menuitem"
                      onClick={() => setMenuOpenPath(null)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-ink transition-colors duration-150 hover:bg-subtle"
                    >
                      <Layers
                        className="h-4 w-4 text-ink-muted"
                        aria-hidden="true"
                      />
                      <span>Developer portal</span>
                    </Link>
                    <Link
                      href="/lists"
                      role="menuitem"
                      onClick={() => setMenuOpenPath(null)}
                      className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-ink transition-colors duration-150 hover:bg-subtle"
                    >
                      <Bookmark
                        className="h-4 w-4 text-ink-muted"
                        aria-hidden="true"
                      />
                      <span>Favorite lists</span>
                    </Link>
                    {isAdmin && (
                      <Link
                        href="/admin"
                        role="menuitem"
                        onClick={() => setMenuOpenPath(null)}
                        className="flex items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-ink transition-colors duration-150 hover:bg-subtle"
                      >
                        <ShieldCheck
                          className="h-4 w-4 text-ink-muted"
                          aria-hidden="true"
                        />
                        <span>Admin moderation</span>
                      </Link>
                    )}
                  </div>

                  <div className="border-t border-hairline pt-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={async () => {
                        setMenuOpenPath(null);
                        await signOut();
                      }}
                      className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-sm text-ink-secondary transition-colors duration-150 hover:bg-subtle hover:text-ink"
                    >
                      <LogOut
                        className="h-4 w-4 text-ink-muted"
                        aria-hidden="true"
                      />
                      <span>Sign out</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openAuthModal()}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline-strong bg-surface px-3 text-sm font-medium whitespace-nowrap text-ink transition-colors duration-150 hover:bg-subtle sm:gap-2 sm:px-4"
            >
              <User className="hidden h-3.5 w-3.5 sm:inline" aria-hidden="true" />
              <span>Sign in</span>
            </button>
          )}
        </div>
      </div>

      <nav
        aria-label="Mobile"
        className="flex items-center justify-around border-t border-hairline px-3 py-2 md:hidden"
      >
        {NAV_ITEMS.filter((item) => item.href !== "/developer").map(
          ({ href, label, icon: Icon }) => {
            const isActive = isNavItemActive(pathname, href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={isActive ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
                  isActive ? "bg-subtle text-ink" : "text-ink-secondary"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{label}</span>
              </Link>
            );
          },
        )}
        {user && (
          <Link
            href="/lists"
            aria-current={pathname.startsWith("/lists") ? "page" : undefined}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
              pathname.startsWith("/lists")
                ? "bg-subtle text-ink"
                : "text-ink-secondary"
            }`}
          >
            <Bookmark className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Lists</span>
          </Link>
        )}
      </nav>
    </header>
  );
}
