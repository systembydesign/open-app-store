"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  User,
  XCircle,
} from "lucide-react";
import { AppIcon } from "@/components/apps/AppIcon";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  CATEGORY_META,
  getAvailablePlatformKeys,
  PLATFORM_META,
} from "@/lib/apps";
import { deleteDeveloperApp, subscribeDeveloperApps } from "@/lib/developer";
import type { AppRecord, AppStatus } from "@/types";
import { AppForm } from "./AppForm";

type PortalView =
  | { kind: "dashboard" }
  | { kind: "submit" }
  | { kind: "edit"; app: AppRecord };

const STATUS_BADGE_STYLES: Record<
  AppStatus,
  { label: string; className: string }
> = {
  pending: {
    label: "Pending Review",
    className:
      "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
  },
  approved: {
    label: "Approved",
    className: "border-oss-fg/25 bg-oss-bg text-oss-fg",
  },
  rejected: {
    label: "Rejected",
    className: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300",
  },
};

function StatusIcon({ status }: { status: AppStatus }) {
  if (status === "approved") {
    return <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />;
  }
  if (status === "rejected") {
    return <XCircle className="h-3.5 w-3.5" aria-hidden="true" />;
  }
  return <Clock className="h-3.5 w-3.5" aria-hidden="true" />;
}

interface DeveloperPortalClientProps {
  initialView?: "dashboard" | "submit";
}

export function DeveloperPortalClient({
  initialView = "dashboard",
}: DeveloperPortalClientProps) {
  const { user, loading: authLoading, openAuthModal } = useAuth();
  const [view, setView] = useState<PortalView>(
    initialView === "submit" ? { kind: "submit" } : { kind: "dashboard" },
  );
  const [appsState, setAppsState] = useState<{
    ownerId: string | null;
    items: AppRecord[];
  }>({ ownerId: null, items: [] });
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const apps = user && appsState.ownerId === user.uid ? appsState.items : [];
  const loadingApps = Boolean(user && appsState.ownerId !== user.uid);

  useEffect(() => {
    if (!user) {
      return;
    }

    const unsubscribe = subscribeDeveloperApps(
      user.uid,
      (nextApps) => {
        setAppsState({ ownerId: user.uid, items: nextApps });
        setLoadError(null);
      },
      (err) => {
        setLoadError(err.message);
        setAppsState({ ownerId: user.uid, items: [] });
      },
    );

    return () => unsubscribe();
  }, [user]);

  async function handleDelete(appId: string, appName: string) {
    setDeletingId(appId);
    setLoadError(null);
    try {
      await deleteDeveloperApp(appId);
      setConfirmDeleteId(null);
      setNotice(`Removed "${appName}" from your submissions.`);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : "Could not delete app.",
      );
    } finally {
      setDeletingId(null);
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
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-ink-muted">
            Developer Portal
          </p>
          <h1 className="font-serif text-4xl font-normal tracking-tight text-ink sm:text-5xl">
            Publish your app to Open App Store
          </h1>
          <p className="text-sm leading-relaxed text-ink-secondary sm:text-base">
            Submit Progressive Web Apps with one-click manifest auto-fill or
            list your cross-platform software for iOS, Android, macOS, Windows,
            Linux, and the Web.
          </p>
        </section>

        <div className="gallery-card space-y-5 rounded-3xl p-7">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-subtle text-ink">
              <User className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-serif text-2xl font-normal text-ink">
                Sign in to continue
              </h2>
              <p className="text-sm text-ink-secondary">
                Sign in with GitHub, Google, or Email to submit apps and track
                review status.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() =>
                openAuthModal(
                  "Sign in to submit apps and manage your developer listings.",
                )
              }
              className="inline-flex h-11 items-center gap-2 rounded-full bg-accent px-6 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-90"
            >
              <User className="h-4 w-4" aria-hidden="true" />
              <span>Sign in to Developer Portal</span>
            </button>
            <Link
              href="/browse"
              className="inline-flex h-11 items-center rounded-full border border-hairline-strong px-5 text-sm font-medium text-ink transition-colors hover:bg-subtle"
            >
              Browse Catalog
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      {/* Header & View Switcher */}
      <section className="flex flex-col gap-5 border-b border-hairline pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2.5">
          <p className="font-mono text-xs uppercase tracking-[0.18em] text-ink-muted">
            Developer Portal
          </p>
          <h1 className="font-serif text-4xl font-normal tracking-tight text-ink sm:text-5xl">
            {view.kind === "submit"
              ? "Submit an app"
              : view.kind === "edit"
                ? `Edit ${view.app.name}`
                : "Your submitted apps"}
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-ink-secondary sm:text-base">
            {view.kind === "submit"
              ? "Auto-fill from a live PWA URL or enter your cross-platform app details manually."
              : view.kind === "edit"
                ? "Update your app's details, media, or platform links. Moderation status and featured placement are managed by editors."
                : "Track editorial review status, read moderation feedback, and keep your app listings up to date."}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setView({ kind: "dashboard" });
            }}
            className={`inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors ${
              view.kind === "dashboard"
                ? "bg-accent text-accent-foreground"
                : "border border-hairline-strong bg-surface text-ink hover:bg-subtle"
            }`}
          >
            <Layers className="h-4 w-4" aria-hidden="true" />
            <span>My Apps ({apps.length})</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setNotice(null);
              setView({ kind: "submit" });
            }}
            className={`inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors ${
              view.kind === "submit"
                ? "bg-accent text-accent-foreground"
                : "border border-hairline-strong bg-surface text-ink hover:bg-subtle"
            }`}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Submit App</span>
          </button>
        </div>
      </section>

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

      {loadError && (
        <div
          role="alert"
          className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {loadError}
        </div>
      )}

      {view.kind === "submit" && (
        <AppForm
          mode="create"
          onSuccess={(_appId, appName) => {
            setNotice(
              `"${appName}" has been submitted for editorial review (status: pending).`,
            );
            setView({ kind: "dashboard" });
          }}
          onCancel={() => setView({ kind: "dashboard" })}
        />
      )}

      {view.kind === "edit" && (
        <AppForm
          key={view.app.id}
          mode="edit"
          initialApp={view.app}
          onSuccess={(_appId, appName) => {
            setNotice(`Saved updates to "${appName}".`);
            setView({ kind: "dashboard" });
          }}
          onCancel={() => setView({ kind: "dashboard" })}
        />
      )}

      {view.kind === "dashboard" && (
        <div className="space-y-4">
          {loadingApps ? (
            <div className="grid gap-4">
              {[1, 2].map((item) => (
                <div
                  key={item}
                  className="h-32 animate-pulse rounded-3xl border border-hairline bg-subtle/60"
                />
              ))}
            </div>
          ) : apps.length === 0 ? (
            <div className="gallery-card flex flex-col items-center justify-center space-y-4 rounded-3xl px-6 py-14 text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-subtle text-ink">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="space-y-1.5">
                <h2 className="font-serif text-2xl font-normal text-ink">
                  No apps submitted yet
                </h2>
                <p className="mx-auto max-w-md text-sm text-ink-secondary">
                  Paste a PWA URL to auto-fill metadata in seconds, or submit
                  any cross-platform app for editorial review.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setView({ kind: "submit" })}
                className="inline-flex h-11 items-center gap-2 rounded-full bg-accent px-6 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-90"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Submit Your First App</span>
              </button>
            </div>
          ) : (
            <div className="grid gap-4">
              {apps.map((app) => {
                const statusMeta = STATUS_BADGE_STYLES[app.status];
                const platformKeys = getAvailablePlatformKeys(app);
                const isConfirmingDelete = confirmDeleteId === app.id;
                const isDeleting = deletingId === app.id;

                return (
                  <article
                    key={app.id}
                    className="gallery-card space-y-4 rounded-3xl p-5 sm:p-6"
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                      <div className="flex items-start gap-4">
                        <AppIcon
                          name={app.name}
                          iconUrl={app.iconUrl}
                          themeColor={app.themeColor}
                          size="md"
                        />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h2 className="font-serif text-xl font-normal text-ink">
                              {app.name}
                            </h2>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-medium ${statusMeta.className}`}
                            >
                              <StatusIcon status={app.status} />
                              <span>{statusMeta.label}</span>
                            </span>
                            {app.featured && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-hairline-strong bg-subtle px-2.5 py-0.5 font-mono text-[11px] text-ink">
                                <Sparkles
                                  className="h-3 w-3"
                                  aria-hidden="true"
                                />
                                Featured
                              </span>
                            )}
                          </div>
                          <p className="text-sm text-ink-secondary">
                            {app.tagline}
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-1 font-mono text-[11px] text-ink-muted">
                            <span>/{app.slug}</span>
                            <span>·</span>
                            <span>{CATEGORY_META[app.category].label}</span>
                            {platformKeys.length > 0 && (
                              <>
                                <span>·</span>
                                <span>
                                  {platformKeys
                                    .map((k) => PLATFORM_META[k].shortLabel)
                                    .join(", ")}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                        {app.status === "approved" && (
                          <Link
                            href={`/apps/${app.slug}`}
                            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline-strong bg-surface px-3.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
                          >
                            <span>View Live</span>
                            <ArrowUpRight
                              className="h-3.5 w-3.5"
                              aria-hidden="true"
                            />
                          </Link>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setNotice(null);
                            setView({ kind: "edit", app });
                          }}
                          className="inline-flex h-9 items-center gap-1.5 rounded-full border border-hairline-strong bg-surface px-3.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </button>

                        {isConfirmingDelete ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleDelete(app.id, app.name)}
                              disabled={isDeleting}
                              className="inline-flex h-9 items-center gap-1 rounded-full bg-red-600 px-3.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                            >
                              {isDeleting && (
                                <Loader2
                                  className="h-3 w-3 animate-spin"
                                  aria-hidden="true"
                                />
                              )}
                              <span>Confirm</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              disabled={isDeleting}
                              className="inline-flex h-9 items-center rounded-full border border-hairline-strong px-3 text-xs text-ink-secondary hover:bg-subtle"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(app.id)}
                            aria-label={`Delete ${app.name}`}
                            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-hairline-strong text-ink-muted transition-colors hover:border-red-500/40 hover:text-red-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    {app.moderationNote && (
                      <div className="flex items-start gap-2.5 rounded-2xl border border-hairline bg-subtle/70 px-4 py-3 text-xs text-ink-secondary">
                        <AlertTriangle
                          className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400"
                          aria-hidden="true"
                        />
                        <div className="space-y-0.5">
                          <p className="font-mono text-[11px] uppercase tracking-[0.12em] text-ink-muted">
                            Moderation Note
                          </p>
                          <p className="leading-relaxed text-ink">
                            {app.moderationNote}
                          </p>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
