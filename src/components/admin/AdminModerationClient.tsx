"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Code2,
  ExternalLink,
  Globe,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
  X,
  XCircle,
} from "lucide-react";
import { AppIcon } from "@/components/apps/AppIcon";
import { OwnerStatus } from "@/components/apps/OwnerStatus";
import { ListingRequestQueue } from "./ListingRequestQueue";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  CATEGORY_META,
  getAvailablePlatformKeys,
  getTimestampMillis,
  HERO_GALLERY_FULL_MESSAGE,
  MAX_HERO_APPS,
  PLATFORM_META,
  PRICING_LABELS,
} from "@/lib/apps";
import type { AppRecord, AppStatus } from "@/types";
import type { PwaCheckResult } from "@/lib/pwa-parser";

const PAGE_SIZE = 50;

const TABS: Array<{ status: AppStatus; label: string }> = [
  { status: "pending", label: "Pending review" },
  { status: "approved", label: "Approved" },
  { status: "rejected", label: "Rejected" },
];

function formatDate(value: AppRecord["createdAt"]): string {
  const date =
    typeof value === "string"
      ? new Date(value)
      : value instanceof Date
        ? value
        : "seconds" in value
          ? new Date(value.seconds * 1000)
          : new Date(0);
  if (Number.isNaN(date.getTime())) {
    return "Unknown date";
  }
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function AdminModerationClient() {
  const { user, loading: authLoading, isAdmin, openAuthModal, getIdToken } =
    useAuth();
  const [activeTab, setActiveTab] = useState<AppStatus>("pending");
  const [apps, setApps] = useState<AppRecord[]>([]);
  const [counts, setCounts] = useState<Record<AppStatus, number>>({
    pending: 0,
    approved: 0,
    rejected: 0,
  });
  const [refreshing, setRefreshing] = useState(false);
  const [loadedOwnerId, setLoadedOwnerId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [notesByAppId, setNotesByAppId] = useState<Record<string, string>>({});
  const [verificationReasonsByAppId, setVerificationReasonsByAppId] = useState<
    Record<string, string>
  >({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [pwaChecksByAppId, setPwaChecksByAppId] = useState<Record<string, PwaCheckResult>>({});

  const loadingQueue =
    refreshing || Boolean(user && isAdmin && loadedOwnerId !== user.uid);

  const fetchQueueData = useCallback(async () => {
    const token = await getIdToken();
    if (!token) {
      throw new Error("Could not acquire authentication token.");
    }

    const response = await fetch("/api/admin/apps", {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    const payload = (await response.json()) as {
      apps?: AppRecord[];
      counts?: Record<AppStatus, number>;
      error?: string;
    };

    if (!response.ok || !payload.apps) {
      throw new Error(payload.error ?? "Failed to load moderation queue.");
    }

    return payload;
  }, [getIdToken]);

  const applyQueuePayload = useCallback(
    (
      ownerId: string,
      payload: {
        apps?: AppRecord[];
        counts?: Record<AppStatus, number>;
      },
    ) => {
      const nextApps = payload.apps ?? [];
      setApps(nextApps);
      if (payload.counts) {
        setCounts(payload.counts);
      }
      setNotesByAppId((prev) => {
        const next = { ...prev };
        for (const app of nextApps) {
          if (next[app.id] === undefined) {
            next[app.id] = app.moderationNote ?? "";
          }
        }
        return next;
      });
      setLoadedOwnerId(ownerId);
    },
    [],
  );

  const loadQueue = useCallback(async () => {
    if (!user || !isAdmin) {
      return;
    }

    setRefreshing(true);
    setError(null);
    try {
      const payload = await fetchQueueData();
      applyQueuePayload(user.uid, payload);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not load moderation queue.",
      );
    } finally {
      setRefreshing(false);
    }
  }, [applyQueuePayload, fetchQueueData, isAdmin, user]);

  useEffect(() => {
    if (!user || !isAdmin) {
      return;
    }

    let cancelled = false;
    fetchQueueData()
      .then((payload) => {
        if (!cancelled) {
          setError(null);
          applyQueuePayload(user.uid, payload);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not load moderation queue.",
          );
          setLoadedOwnerId(user.uid);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [applyQueuePayload, fetchQueueData, isAdmin, user]);

  const heroGalleryApps = useMemo(() => {
    return apps
      .filter((app) => app.status === "approved" && app.featured)
      .sort((a, b) => {
        const updatedDiff =
          getTimestampMillis(b.updatedAt) - getTimestampMillis(a.updatedAt);
        if (updatedDiff !== 0) {
          return updatedDiff;
        }
        return b.ratingAvg - a.ratingAvg;
      });
  }, [apps]);

  const isHeroFull = heroGalleryApps.length >= MAX_HERO_APPS;

  const filteredApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return apps.filter((app) => {
      if (app.status !== activeTab) {
        return false;
      }
      if (!q) {
        return true;
      }
      const categoryLabel = CATEGORY_META[app.category].label.toLowerCase();
      return (
        app.name.toLowerCase().includes(q) ||
        app.slug.toLowerCase().includes(q) ||
        app.tagline.toLowerCase().includes(q) ||
        app.category.toLowerCase().includes(q) ||
        categoryLabel.includes(q)
      );
    });
  }, [activeTab, apps, searchQuery]);

  const visibleApps = useMemo(
    () => filteredApps.slice(0, visibleCount),
    [filteredApps, visibleCount],
  );

  async function moderateApp(
    app: AppRecord,
    nextStatus: AppStatus,
    nextFeatured?: boolean,
  ) {
    setError(null);
    setNotice(null);
    setBusyKey(`${app.id}:${nextStatus}:${String(nextFeatured ?? "")}`);

    try {
      const token = await getIdToken();
      if (!token) {
        throw new Error("Authentication token unavailable.");
      }

      const noteText = (notesByAppId[app.id] ?? "").trim();

      const response = await fetch(`/api/admin/apps/${app.id}/moderate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          status: nextStatus,
          revision: app.revision,
          moderationNote: noteText.length > 0 ? noteText : null,
          ...(nextFeatured !== undefined ? { featured: nextFeatured } : {}),
        }),
      });

      const payload = (await response.json()) as {
        app?: AppRecord;
        error?: string;
        pwaCheck?: PwaCheckResult;
      };

      if (payload.pwaCheck) {
        setPwaChecksByAppId((prev) => ({ ...prev, [app.id]: payload.pwaCheck! }));
      }

      if (response.status === 409) {
        // The queue may be stale; show the current content next to the error.
        await loadQueue();
      }

      if (!response.ok || !payload.app) {
        throw new Error(payload.error ?? "Moderation request failed.");
      }

      const updated = payload.app;
      setApps((prev) => {
        const nextList = prev.map((item) =>
          item.id === updated.id ? updated : item,
        );
        const nextCounts: Record<AppStatus, number> = {
          pending: 0,
          approved: 0,
          rejected: 0,
        };
        for (const item of nextList) {
          nextCounts[item.status] += 1;
        }
        setCounts(nextCounts);
        return nextList;
      });
      setNotesByAppId((prev) => ({
        ...prev,
        [updated.id]: updated.moderationNote ?? "",
      }));

      if (nextFeatured !== undefined && app.status === nextStatus) {
        setNotice(
          updated.featured
            ? `Promoted "${updated.name}" to the homepage hero gallery.`
            : `Removed "${updated.name}" from the homepage hero gallery.`,
        );
      } else if (nextStatus === "approved") {
        setNotice(`Approved "${updated.name}" and published to storefront.${payload.pwaCheck?.checks.some((check) => check.status === "warning") ? " PWA checks also reported warnings; review them below." : ""}`);
      } else if (nextStatus === "rejected") {
        setNotice(`Rejected "${updated.name}".`);
      } else {
        setNotice(`Moved "${updated.name}" back to Pending Review.`);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update app status.",
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function updateOwnerVerification(
    app: AppRecord,
    action: "verify" | "revoke",
  ) {
    const reason = (verificationReasonsByAppId[app.id] ?? "").trim();
    if (reason.length < 3) {
      setError("Please enter a short reason (at least 3 characters) before changing owner verification.");
      return;
    }

    setError(null);
    setNotice(null);
    setBusyKey(`${app.id}:verification:${action}`);

    try {
      const token = await getIdToken();
      if (!token) {
        throw new Error("Authentication token unavailable.");
      }

      const response = await fetch(`/api/admin/apps/${app.id}/verification`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action, reason, revision: app.revision }),
      });

      const payload = (await response.json()) as {
        app?: AppRecord;
        error?: string;
      };

      if (response.status === 409) {
        await loadQueue();
      }

      if (!response.ok || !payload.app) {
        throw new Error(
          payload.error ?? "Owner verification request failed.",
        );
      }

      const updated = payload.app;
      setApps((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      setVerificationReasonsByAppId((prev) => ({
        ...prev,
        [updated.id]: "",
      }));
      setNotice(
        action === "verify"
          ? `Manually verified owner for "${updated.name}".`
          : `Revoked owner verification for "${updated.name}".`,
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not update owner verification.",
      );
    } finally {
      setBusyKey(null);
    }
  }

  if (authLoading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <Loader2
          className="h-6 w-6 animate-spin text-ink-muted"
          aria-hidden="true"
        />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl space-y-8">
        <section className="space-y-3 border-b border-hairline pb-8">
          <h1 className="font-serif text-[clamp(2.25rem,4.5vw,3.5rem)] leading-[1.06] font-normal tracking-[-0.03em] text-ink">
            Editorial review queue
          </h1>
          <p className="max-w-[58ch] text-base leading-relaxed text-ink-secondary">
            Sign in with an administrator account to review pending app
            submissions and curate featured highlights.
          </p>
        </section>

        <div className="gallery-card space-y-5 rounded-3xl p-7">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-subtle text-ink">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-serif text-2xl font-normal text-ink">
                Administrator sign-in required
              </h2>
              <p className="text-sm text-ink-secondary">
                This area is restricted to accounts with the Firebase{" "}
                <code className="rounded bg-subtle px-1.5 py-0.5 text-sm font-medium text-ink">
                  admin
                </code>{" "}
                custom claim.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() =>
              openAuthModal("Sign in with your administrator account.")
            }
            className="inline-flex h-11 items-center gap-2 rounded-full bg-accent px-6 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-90"
          >
            <User className="h-4 w-4" aria-hidden="true" />
            <span>Sign in</span>
          </button>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-2xl space-y-8">
        <section className="space-y-3 border-b border-hairline pb-8">
          <h1 className="font-serif text-[clamp(2.25rem,4.5vw,3.5rem)] leading-[1.06] font-normal tracking-[-0.03em] text-ink">
            Access denied
          </h1>
        </section>

        <div className="gallery-card space-y-5 rounded-3xl p-7">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-red-500/10 text-red-600 dark:text-red-400">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </span>
            <div className="space-y-1">
              <h2 className="font-serif text-2xl font-normal text-ink">
                Administrator privileges required
              </h2>
              <p className="text-sm leading-relaxed text-ink-secondary">
                Your account ({user.email ?? user.uid}) does not have the{" "}
                <code className="rounded bg-subtle px-1.5 py-0.5 text-sm font-medium text-ink">
                  admin: true
                </code>{" "}
                custom claim required to moderate submissions.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              href="/"
              className="inline-flex h-10 items-center rounded-full bg-accent px-5 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-90"
            >
              Return to Discover
            </Link>
            <Link
              href="/developer"
              className="inline-flex h-10 items-center rounded-full border border-hairline-strong px-5 text-sm font-medium text-ink transition-colors hover:bg-subtle"
            >
              Go to Developer Portal
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <ListingRequestQueue />
      <section className="flex flex-col gap-5 border-b border-hairline pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2.5">
          <h1 className="font-serif text-[clamp(2.25rem,4.5vw,3.5rem)] leading-[1.06] font-normal tracking-[-0.03em] text-ink">
            Review and curate apps
          </h1>
          <p className="max-w-[58ch] text-base leading-relaxed text-ink-secondary">
            Inspect incoming submissions, verify links and media, approve or
            reject with developer feedback, and feature standout apps on
            Discover.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadQueue()}
          disabled={loadingQueue}
          className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full border border-hairline-strong bg-surface px-4 text-sm font-medium text-ink transition-colors duration-150 hover:bg-subtle disabled:opacity-60"
        >
          <RefreshCw
            className={`h-4 w-4 ${loadingQueue ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          <span>Refresh</span>
        </button>
      </section>

      {/* Homepage Hero Gallery Management Strip */}
      <section
        aria-labelledby="hero-gallery-admin-heading"
        className="gallery-card space-y-4 rounded-3xl p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-hairline pb-3.5">
          <div className="space-y-1">
            <h2
              id="hero-gallery-admin-heading"
              className="font-serif text-2xl font-normal tracking-[-0.02em] text-ink"
            >
              Homepage hero gallery{" "}
              <span className="font-sans text-sm font-medium text-ink-muted tabular-nums">
                ({heroGalleryApps.length} / {MAX_HERO_APPS})
              </span>
            </h2>
            <p className="text-sm text-ink-secondary">
              Promoted apps appear in the homepage slider. When none are
              selected, the top {MAX_HERO_APPS} approved apps appear
              automatically.
            </p>
          </div>
          {activeTab !== "approved" && (
            <button
              type="button"
              onClick={() => {
                setActiveTab("approved");
                setVisibleCount(PAGE_SIZE);
              }}
              className="text-sm font-medium text-ink underline-offset-4 hover:underline"
            >
              Browse approved apps
            </button>
          )}
        </div>

        {heroGalleryApps.length === 0 ? (
          <p className="text-sm text-ink-muted">
            No apps are currently promoted. Switch to the Approved tab, search
            for an app, and click Promote to hero.
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {heroGalleryApps.map((app) => {
              const isRemoving = busyKey === `${app.id}:approved:false`;
              return (
                <div
                  key={app.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-hairline bg-canvas px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <AppIcon
                      name={app.name}
                      iconUrl={app.iconUrl}
                      themeColor={app.themeColor}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <Link
                        href={`/apps/${app.slug}`}
                        target="_blank"
                        className="block truncate text-sm font-medium text-ink hover:underline"
                      >
                        {app.name}
                      </Link>
                      <p className="truncate text-sm text-ink-muted">
                        {CATEGORY_META[app.category].label}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={Boolean(busyKey?.startsWith(`${app.id}:`))}
                    onClick={() => void moderateApp(app, "approved", false)}
                    aria-label={`Remove ${app.name} from hero gallery`}
                    title="Remove from hero"
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-hairline-strong bg-surface px-2.5 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:bg-subtle hover:text-ink disabled:opacity-60"
                  >
                    {isRemoving ? (
                      <Loader2
                        className="h-3.5 w-3.5 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span className="sr-only sm:not-sr-only">Remove</span>
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Tabs + Search */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="tablist"
          aria-label="Moderation status tabs"
          className="inline-flex flex-wrap items-center rounded-full border border-hairline bg-subtle p-1"
        >
          {TABS.map(({ status, label }) => {
            const active = activeTab === status;
            return (
              <button
                key={status}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveTab(status);
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`inline-flex h-9 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors duration-150 ${
                  active
                    ? "bg-surface text-ink shadow-xs"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                <span>{label}</span>
                <span className="text-ink-muted tabular-nums">
                  {counts[status]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-80">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-ink-muted"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              setVisibleCount(PAGE_SIZE);
            }}
            placeholder="Search by name, slug, tagline, or category..."
            aria-label="Search moderation queue"
            className="h-10 w-full rounded-full border border-hairline-strong bg-surface pr-4 pl-10 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
          />
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-2xl border border-oss-fg/25 bg-oss-bg px-4 py-3 text-sm text-oss-fg"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-xs underline underline-offset-2"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {loadingQueue && apps.length === 0 ? (
        <div className="grid gap-5">
          {[1, 2].map((item) => (
            <div
              key={item}
              className="h-56 animate-pulse rounded-3xl border border-hairline bg-subtle/60"
            />
          ))}
        </div>
      ) : filteredApps.length === 0 ? (
        <div className="gallery-card flex flex-col items-center justify-center space-y-2 rounded-3xl px-6 py-14 text-center">
          <Clock className="h-6 w-6 text-ink-muted" aria-hidden="true" />
          <h2 className="font-serif text-2xl font-normal text-ink">
            No {activeTab} apps
          </h2>
          <p className="text-sm text-ink-secondary">
            {searchQuery.trim()
              ? "No apps match your current filter."
              : activeTab === "pending"
                ? "The moderation queue is all caught up."
                : `There are currently no ${activeTab} apps in Firestore.`}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {visibleApps.map((app) => {
            const platformKeys = getAvailablePlatformKeys(app);
            const noteValue = notesByAppId[app.id] ?? "";
            const verificationReason = verificationReasonsByAppId[app.id] ?? "";
            const isAppBusy = Boolean(busyKey?.startsWith(`${app.id}:`));
            const isVerified = Boolean(app.ownerVerifiedAt);
            const isManualVerified =
              isVerified && app.ownerVerificationMethod === "manual";
            const promoteDisabled = isAppBusy || (!app.featured && isHeroFull);

            return (
              <article
                key={app.id}
                className="gallery-card space-y-6 rounded-3xl p-6 sm:p-7"
              >
                {/* Inline Storefront Preview */}
                <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-4">
                    <AppIcon
                      name={app.name}
                      iconUrl={app.iconUrl}
                      themeColor={app.themeColor}
                      size="lg"
                    />
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <h2 className="font-serif text-2xl font-normal text-ink">
                          {app.name}
                        </h2>
                        {app.isOpenSource && (
                          <span className="text-sm font-medium text-oss-fg">
                            · Open Source{app.license ? ` (${app.license})` : ""}
                          </span>
                        )}
                        {app.featured && (
                          <span className="text-sm font-medium text-ink-secondary">
                            · In hero gallery
                          </span>
                        )}
                        <OwnerStatus app={app} compact />
                      </div>

                      <p className="text-base text-ink-secondary">
                        {app.tagline}
                      </p>

                      <div className="flex flex-wrap items-center gap-2 text-sm text-ink-muted">
                        <span>/{app.slug}</span>
                        <span>·</span>
                        <span>{CATEGORY_META[app.category].label}</span>
                        <span>·</span>
                        <span>{PRICING_LABELS[app.pricing]}</span>
                        <span>·</span>
                        <span className="tabular-nums">
                          Submitted {formatDate(app.createdAt)}
                        </span>
                        <span>·</span>
                        <span className="truncate">Owner: {app.ownerId}</span>
                      </div>
                    </div>
                  </div>

                  {app.status === "approved" && (
                    <Link
                      href={`/apps/${app.slug}`}
                      target="_blank"
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-hairline-strong bg-surface px-3.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
                    >
                      <span>Storefront</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  )}
                </div>

                {/* Description */}
                <p className="whitespace-pre-line text-sm leading-relaxed text-ink-secondary">
                  {app.description}
                </p>

                {/* Platforms & Repo Links */}
                <div className="flex flex-wrap gap-2">
                  {platformKeys.map((key) => {
                    const link = app.platforms[key];
                    if (!link) {
                      return null;
                    }
                    return (
                      <a
                        key={key}
                        href={link.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
                      >
                        <span>{PLATFORM_META[key].shortLabel}</span>
                        <span className="max-w-[180px] truncate text-sm text-ink-muted">
                          {link.url.replace(/^https?:\/\//, "")}
                        </span>
                        <ExternalLink
                          className="h-3 w-3 shrink-0 text-ink-muted"
                          aria-hidden="true"
                        />
                      </a>
                    );
                  })}

                  {app.websiteUrl && (
                    <a
                      href={app.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
                    >
                      <Globe
                        className="h-3.5 w-3.5 shrink-0 text-ink-muted"
                        aria-hidden="true"
                      />
                      <span>Website</span>
                      <span className="max-w-[180px] truncate text-sm text-ink-muted">
                        {app.websiteUrl.replace(/^https?:\/\//, "")}
                      </span>
                      <ExternalLink
                        className="h-3 w-3 shrink-0 text-ink-muted"
                        aria-hidden="true"
                      />
                    </a>
                  )}

                  {app.isOpenSource && app.repoUrl && (
                    <a
                      href={app.repoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-oss-fg/25 bg-oss-bg px-3 py-1.5 text-xs font-medium text-oss-fg transition-opacity hover:opacity-90"
                    >
                      <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Source Repository</span>
                      <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  )}
                </div>

                {/* Screenshots preview */}
                {app.screenshots.length > 0 && (
                  <div className="grid gap-3 sm:grid-cols-3">
                    {app.screenshots.slice(0, 6).map((src, index) => (
                      <a
                        key={`${src}-${index}`}
                        href={src}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group overflow-hidden rounded-2xl border border-hairline bg-subtle"
                      >
                        <div className="aspect-[16/10] w-full overflow-hidden">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={src}
                            alt={`${app.name} screenshot ${index + 1}`}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                        </div>
                      </a>
                    ))}
                  </div>
                )}

                {/* Moderation Controls */}
                <div className="space-y-4 border-t border-hairline pt-5">
                  {pwaChecksByAppId[app.id] && (
                    <section aria-label="PWA checks" className="rounded-2xl border border-hairline bg-canvas p-4">
                      <h3 className="text-sm font-semibold text-ink">PWA checks · informational, not a certification</h3>
                      <ul className="mt-2 space-y-1.5 text-sm">
                        {pwaChecksByAppId[app.id]!.checks.map((check) => (
                          <li key={check.code} className={check.status === "block" ? "text-red-700 dark:text-red-300" : check.status === "warning" ? "text-amber-700 dark:text-amber-300" : "text-ink-secondary"}>
                            <span className="font-medium">{check.status === "pass" ? "Pass" : check.status === "warning" ? "Warning" : "Blocked"}:</span> {check.message}
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                  <label className="block space-y-1.5">
                    <span className="text-sm font-medium text-ink-secondary">
                      Moderation note (optional, visible to developer)
                    </span>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={noteValue}
                      onChange={(event) =>
                        setNotesByAppId((prev) => ({
                          ...prev,
                          [app.id]: event.target.value,
                        }))
                      }
                      placeholder="Add optional approval feedback or a clear reason if rejecting..."
                      className="w-full rounded-2xl border border-hairline-strong bg-canvas px-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                    />
                  </label>

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {app.status !== "approved" && (
                        <button
                          type="button"
                          disabled={isAppBusy}
                          onClick={() => void moderateApp(app, "approved")}
                          className="inline-flex h-10 items-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
                        >
                          {isAppBusy ? (
                            <Loader2
                              className="h-4 w-4 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <CheckCircle2
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                          )}
                          <span>Approve &amp; Publish</span>
                        </button>
                      )}

                      {app.status !== "rejected" && (
                        <button
                          type="button"
                          disabled={isAppBusy}
                          onClick={() =>
                            void moderateApp(app, "rejected", false)
                          }
                          className="inline-flex h-10 items-center gap-2 rounded-full border border-red-500/40 bg-red-500/10 px-5 text-sm font-medium text-red-700 transition-colors hover:bg-red-500/20 disabled:opacity-60 dark:text-red-300"
                        >
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                          <span>Reject</span>
                        </button>
                      )}

                      {app.status === "rejected" && (
                        <button
                          type="button"
                          disabled={isAppBusy}
                          onClick={() =>
                            void moderateApp(app, "pending", false)
                          }
                          className="inline-flex h-10 items-center gap-2 rounded-full border border-hairline-strong px-4 text-sm font-medium text-ink transition-colors hover:bg-subtle disabled:opacity-60"
                        >
                          <Clock className="h-4 w-4" aria-hidden="true" />
                          <span>Move to Pending</span>
                        </button>
                      )}
                    </div>

                    {app.status === "approved" && (
                      <button
                        type="button"
                        disabled={promoteDisabled}
                        title={
                          !app.featured && isHeroFull
                            ? HERO_GALLERY_FULL_MESSAGE
                            : undefined
                        }
                        onClick={() =>
                          void moderateApp(app, "approved", !app.featured)
                        }
                        aria-pressed={app.featured}
                        className={`inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-55 ${
                          app.featured
                            ? "border-ink bg-accent text-accent-foreground"
                            : "border-hairline-strong bg-surface text-ink hover:bg-subtle"
                        }`}
                      >
                        <Sparkles className="h-4 w-4" aria-hidden="true" />
                        <span>
                          {app.featured ? "In hero gallery" : "Promote to hero"}
                        </span>
                      </button>
                    )}
                  </div>

                  {/* Manual Owner Verification Controls */}
                  <div className="space-y-3 rounded-2xl border border-hairline bg-canvas p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <h3 className="text-sm font-semibold text-ink">
                          Owner verification
                        </h3>
                        <p className="text-xs text-ink-secondary">
                          {isManualVerified
                            ? `Manually verified${app.ownerVerifiedBy ? ` by ${app.ownerVerifiedBy}` : ""}${app.ownerVerifiedAt ? ` on ${formatDate(app.ownerVerifiedAt)}` : ""}.${app.ownerVerificationReason ? ` Reason: ${app.ownerVerificationReason}` : ""}`
                            : isVerified
                              ? `Verified via DNS domain proof${app.ownerVerifiedDomain ? ` (${app.ownerVerifiedDomain})` : ""}${app.ownerVerifiedAt ? ` on ${formatDate(app.ownerVerifiedAt)}` : ""}.`
                              : "Unverified. Manual admin verification is recorded with reviewer, timestamp, and reason, and displayed distinctly from DNS domain proof."}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        maxLength={500}
                        value={verificationReason}
                        onChange={(event) =>
                          setVerificationReasonsByAppId((prev) => ({
                            ...prev,
                            [app.id]: event.target.value,
                          }))
                        }
                        aria-label={`Owner verification reason for ${app.name}`}
                        placeholder={
                          isVerified
                            ? "Reason for revoking verification (required)..."
                            : "Reason for manual verification (required, e.g. confirmed via official repo)..."
                        }
                        className="h-10 flex-1 rounded-full border border-hairline-strong bg-surface px-4 text-sm text-ink placeholder:text-ink-muted focus:border-ink focus:outline-none"
                      />

                      {isVerified ? (
                        <button
                          type="button"
                          disabled={
                            isAppBusy || verificationReason.trim().length < 3
                          }
                          onClick={() =>
                            void updateOwnerVerification(app, "revoke")
                          }
                          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full border border-red-500/40 bg-red-500/10 px-4 text-sm font-medium text-red-700 transition-colors hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-55 dark:text-red-300"
                        >
                          {busyKey === `${app.id}:verification:revoke` ? (
                            <Loader2
                              className="h-4 w-4 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <ShieldAlert
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                          )}
                          <span>Revoke verification</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={
                            isAppBusy || verificationReason.trim().length < 3
                          }
                          onClick={() =>
                            void updateOwnerVerification(app, "verify")
                          }
                          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full border border-oss-fg/30 bg-oss-bg px-4 text-sm font-medium text-oss-fg transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-55"
                        >
                          {busyKey === `${app.id}:verification:verify` ? (
                            <Loader2
                              className="h-4 w-4 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <ShieldCheck
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                          )}
                          <span>Verify owner (manual)</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}

          {filteredApps.length > visibleApps.length && (
            <div className="flex flex-col items-center gap-3 pt-2">
              <p className="text-sm text-ink-muted tabular-nums">
                Showing {visibleApps.length} of {filteredApps.length} apps
              </p>
              <button
                type="button"
                onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                className="inline-flex h-10 items-center rounded-full border border-hairline-strong bg-surface px-5 text-sm font-medium text-ink transition-colors duration-150 hover:bg-subtle"
              >
                Show more
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
