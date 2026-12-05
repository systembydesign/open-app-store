"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Bookmark,
  Check,
  FolderPlus,
  Loader2,
  Pencil,
  Trash2,
  User,
  X,
} from "lucide-react";
import { AppIcon } from "@/components/apps/AppIcon";
import { useAuth } from "@/components/auth/AuthProvider";
import { CATEGORY_META } from "@/lib/apps";
import {
  buildCatalogIndex,
  createFavoriteList,
  DEFAULT_LIST_SUGGESTIONS,
  deleteFavoriteList,
  fetchViewerAccessibleApp,
  getFavoriteListAppDisplayName,
  getFavoriteListAppHref,
  getFavoriteListAppStatusLabel,
  getUnresolvedListAppIds,
  resolveFavoriteListEntry,
  removeAppFromListIds,
  renameFavoriteList,
  subscribeUserFavoriteLists,
  updateFavoriteListApps,
  validateFavoriteListName,
} from "@/lib/lists";
import type { PublicApp, FavoriteList } from "@/types";

interface FavoriteListsClientProps {
  catalogApps: PublicApp[];
}

export function FavoriteListsClient({ catalogApps }: FavoriteListsClientProps) {
  const { user, loading: authLoading, openAuthModal } = useAuth();
  const [listsState, setListsState] = useState<{
    ownerId: string | null;
    items: FavoriteList[];
  }>({ ownerId: null, items: [] });
  const [newListName, setNewListName] = useState("");
  const [creating, setCreating] = useState(false);
  const [editingListId, setEditingListId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const lists = useMemo(
    () => (user && listsState.ownerId === user.uid ? listsState.items : []),
    [user, listsState],
  );
  const loadingLists = Boolean(user && listsState.ownerId !== user.uid);

  const catalogIndex = useMemo(
    () => buildCatalogIndex(catalogApps),
    [catalogApps],
  );

  // Direct lookups for saved apps missing from the public catalog snapshot
  // (e.g. the viewer's own pending apps). Keyed by viewer so a sign-out or
  // account switch never reuses another user's results.
  const [lookupState, setLookupState] = useState<{
    viewerId: string | null;
    items: Map<string, PublicApp | null>;
  }>({ viewerId: null, items: new Map() });
  const lookups = useMemo(
    () =>
      user && lookupState.viewerId === user.uid
        ? lookupState.items
        : new Map<string, PublicApp | null>(),
    [user, lookupState],
  );

  // A stable string key so the lookup effect only re-runs when the set of
  // unresolved IDs actually changes.
  const unresolvedKey = useMemo(
    () => getUnresolvedListAppIds(lists, catalogIndex, lookups).join("\n"),
    [lists, catalogIndex, lookups],
  );

  useEffect(() => {
    if (!user || !unresolvedKey) {
      return;
    }
    const unresolvedAppIds = unresolvedKey.split("\n");
    let cancelled = false;
    const viewerId = user.uid;

    void Promise.all(
      unresolvedAppIds.map(
        async (appId) => [appId, await fetchViewerAccessibleApp(appId)] as const,
      ),
    ).then((results) => {
      if (cancelled) {
        return;
      }
      setLookupState((previous) => {
        const items = new Map(
          previous.viewerId === viewerId ? previous.items : undefined,
        );
        for (const [appId, app] of results) {
          items.set(appId, app);
        }
        return { viewerId, items };
      });
    });

    return () => {
      cancelled = true;
    };
  }, [user, unresolvedKey]);

  useEffect(() => {
    if (!user) {
      return;
    }

    const unsubscribe = subscribeUserFavoriteLists(
      user.uid,
      (nextLists) => {
        setListsState({ ownerId: user.uid, items: nextLists });
      },
      (err) => {
        setError(err.message);
        setListsState({ ownerId: user.uid, items: [] });
      },
    );

    return () => unsubscribe();
  }, [user]);

  async function handleCreateList(nameToCreate: string) {
    if (!user) {
      return;
    }
    setError(null);
    const validation = validateFavoriteListName(nameToCreate);
    if (!validation.valid || !validation.value) {
      setError(validation.error ?? "Please enter a valid list name.");
      return;
    }

    setCreating(true);
    try {
      await createFavoriteList(user.uid, validation.value, []);
      setNewListName("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create favorite list.",
      );
    } finally {
      setCreating(false);
    }
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await handleCreateList(newListName);
  }

  async function handleSaveRename(listId: string) {
    setError(null);
    const validation = validateFavoriteListName(editingName);
    if (!validation.valid || !validation.value) {
      setError(validation.error ?? "Please enter a valid list name.");
      return;
    }

    setBusyKey(`rename:${listId}`);
    try {
      await renameFavoriteList(listId, validation.value);
      setEditingListId(null);
      setEditingName("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not rename favorite list.",
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteList(listId: string) {
    setError(null);
    setBusyKey(`delete:${listId}`);
    try {
      await deleteFavoriteList(listId);
      setConfirmDeleteId(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not delete favorite list.",
      );
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRemoveApp(list: FavoriteList, appId: string) {
    setError(null);
    setBusyKey(`remove:${list.id}:${appId}`);
    try {
      const nextAppIds = removeAppFromListIds(list.appIds, appId);
      await updateFavoriteListApps(list.id, nextAppIds);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Could not remove app from favorite list.",
      );
    } finally {
      setBusyKey(null);
    }
  }

  if (authLoading) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-ink-muted">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
        Checking your account…
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl py-8">
        <div className="gallery-card space-y-6 rounded-3xl p-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-hairline-strong bg-subtle text-ink">
            <Bookmark className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-2.5">
            <h1 className="font-serif text-[clamp(2.25rem,4.5vw,3.5rem)] leading-[1.06] font-normal tracking-[-0.03em] text-ink">
              Curate your favorite apps
            </h1>
            <p className="mx-auto max-w-[46ch] text-base leading-relaxed text-ink-secondary">
              Sign in to organize PWAs and cross-platform tools into custom
              lists like Favorites, Daily Tools, or Design.
            </p>
          </div>
          <div className="flex items-center justify-center pt-2">
            <button
              type="button"
              onClick={() =>
                openAuthModal("Sign in to view and manage your favorite lists.")
              }
              className="inline-flex h-11 items-center gap-2 rounded-full bg-accent px-6 text-sm font-medium text-accent-foreground transition-opacity duration-150 hover:opacity-90"
            >
              <User className="h-4 w-4" aria-hidden="true" />
              <span>Sign in</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-12">
      {/* Header & Create Form */}
      <section className="flex flex-col justify-between gap-6 border-b border-hairline pb-8 lg:flex-row lg:items-end">
        <div className="space-y-2">
          <h1 className="font-serif text-[clamp(2.25rem,4.5vw,3.5rem)] leading-[1.06] font-normal tracking-[-0.03em] text-ink">
            Favorite lists
          </h1>
          <p className="max-w-[54ch] text-base leading-relaxed text-ink-secondary">
            Group your go-to PWAs and desktop apps into personal shelves. Only
            you can see or edit your lists.
          </p>
        </div>

        <form
          onSubmit={handleCreateSubmit}
          className="flex w-full max-w-md items-center gap-2"
        >
          <input
            type="text"
            value={newListName}
            onChange={(event) => setNewListName(event.target.value)}
            maxLength={80}
            placeholder="Create a list (e.g. Daily Tools)…"
            aria-label="New favorite list name"
            className="h-11 min-w-0 flex-1 rounded-full border border-hairline-strong bg-surface px-4 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />
          <button
            type="submit"
            disabled={creating || !newListName.trim()}
            className="inline-flex h-11 shrink-0 items-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-55"
          >
            {creating ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <FolderPlus className="h-4 w-4" aria-hidden="true" />
            )}
            <span>New List</span>
          </button>
        </form>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {loadingLists ? (
        <div className="flex items-center justify-center py-16 text-sm text-ink-muted">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
          Loading your favorite lists…
        </div>
      ) : lists.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-hairline-strong bg-surface/60 p-10 text-center">
          <div className="mx-auto max-w-md space-y-4">
            <h2 className="font-serif text-2xl font-normal text-ink">
              Start your first collection
            </h2>
            <p className="text-sm leading-relaxed text-ink-secondary">
              Create a custom list above or pick a starter shelf below, then use{" "}
              <strong>Save to List</strong> on any app page.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              {DEFAULT_LIST_SUGGESTIONS.map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  disabled={creating}
                  onClick={() => handleCreateList(suggestion)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-hairline-strong bg-surface px-4 py-2 text-xs font-medium text-ink transition-colors hover:bg-subtle disabled:opacity-55"
                >
                  <FolderPlus className="h-3.5 w-3.5 text-ink-muted" aria-hidden="true" />
                  <span>{suggestion}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-8">
          {lists.map((list) => {
            const isEditing = editingListId === list.id;
            const isConfirmingDelete = confirmDeleteId === list.id;

            return (
              <section
                key={list.id}
                aria-labelledby={`list-heading-${list.id}`}
                className="space-y-6"
              >
                <div className="flex flex-col justify-between gap-4 border-b border-hairline pb-4 sm:flex-row sm:items-center">
                  {isEditing ? (
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        void handleSaveRename(list.id);
                      }}
                      className="flex flex-1 flex-wrap items-center gap-2"
                    >
                      <input
                        type="text"
                        value={editingName}
                        onChange={(event) => setEditingName(event.target.value)}
                        maxLength={80}
                        aria-label="Rename list"
                        autoFocus
                        className="h-9 min-w-[200px] flex-1 rounded-xl border border-hairline-strong bg-canvas px-3 text-sm text-ink focus:border-accent focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={busyKey === `rename:${list.id}`}
                        className="inline-flex h-9 items-center gap-1 rounded-full bg-accent px-3.5 text-xs font-medium text-accent-foreground hover:opacity-90 disabled:opacity-55"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Save</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingListId(null);
                          setEditingName("");
                        }}
                        className="inline-flex h-9 items-center gap-1 rounded-full border border-hairline-strong px-3.5 text-xs font-medium text-ink-secondary hover:text-ink"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Cancel</span>
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-baseline gap-3">
                      <h2
                        id={`list-heading-${list.id}`}
                        className="font-serif text-2xl font-normal tracking-[-0.02em] text-ink"
                      >
                        {list.name}
                      </h2>
                      <span className="text-sm text-ink-muted tabular-nums">
                        {list.appIds.length}{" "}
                        {list.appIds.length === 1 ? "app" : "apps"}
                      </span>
                    </div>
                  )}

                  {!isEditing && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingListId(list.id);
                          setEditingName(list.name);
                          setConfirmDeleteId(null);
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-hairline px-3 text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle hover:text-ink"
                      >
                        <Pencil className="h-3 w-3" aria-hidden="true" />
                        <span>Rename</span>
                      </button>

                      {isConfirmingDelete ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyKey === `delete:${list.id}`}
                            onClick={() => handleDeleteList(list.id)}
                            className="inline-flex h-8 items-center gap-1 rounded-full bg-red-600 px-3 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-55"
                          >
                            {busyKey === `delete:${list.id}` ? (
                              <Loader2
                                className="h-3 w-3 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            )}
                            <span>Confirm delete</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="inline-flex h-8 items-center rounded-full border border-hairline px-3 text-xs text-ink-secondary hover:text-ink"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(list.id)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-hairline px-3 text-xs font-medium text-ink-secondary transition-colors hover:border-red-500/40 hover:text-red-600 dark:hover:text-red-400"
                        >
                          <Trash2 className="h-3 w-3" aria-hidden="true" />
                          <span>Delete</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {list.appIds.length === 0 ? (
                  <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-dashed border-hairline bg-canvas/60 px-5 py-6 sm:flex-row sm:items-center">
                    <p className="text-sm text-ink-secondary">
                      No apps saved in this list yet.
                    </p>
                    <Link
                      href="/browse"
                      className="inline-flex items-center gap-1 text-xs font-medium text-ink hover:underline"
                    >
                      <span>Explore apps</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                ) : (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {list.appIds.map((appId) => {
                      const entry = resolveFavoriteListEntry(
                        appId,
                        catalogIndex,
                        lookups,
                      );
                      const isRemoving =
                        busyKey === `remove:${list.id}:${appId}`;

                      if (entry.kind === "loading") {
                        return (
                          <div
                            key={appId}
                            className="gallery-card flex items-center gap-3 rounded-2xl p-4 text-sm text-ink-muted"
                          >
                            <Loader2
                              className="h-4 w-4 animate-spin"
                              aria-hidden="true"
                            />
                            <span>Loading app…</span>
                          </div>
                        );
                      }

                      if (entry.kind === "unavailable") {
                        return (
                          <div
                            key={appId}
                            className="gallery-card flex items-center justify-between gap-3 rounded-2xl p-4"
                          >
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-ink-secondary">
                                Unavailable app
                              </p>
                              <p className="text-sm text-ink-muted">
                                App no longer in public catalog
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={isRemoving}
                              onClick={() => handleRemoveApp(list, appId)}
                              className="shrink-0 rounded-full border border-hairline px-3 py-1 text-sm text-ink-secondary hover:text-ink"
                            >
                              Remove
                            </button>
                          </div>
                        );
                      }

                      const { app } = entry;
                      const appName = getFavoriteListAppDisplayName(app);
                      const statusLabel =
                        entry.kind === "accessible"
                          ? getFavoriteListAppStatusLabel(app)
                          : null;

                      return (
                        <div
                          key={appId}
                          className="gallery-card flex flex-col justify-between gap-4 rounded-2xl p-5"
                        >
                          <Link
                            href={getFavoriteListAppHref(app)}
                            className="group flex items-start gap-3.5"
                          >
                            <AppIcon
                              name={appName}
                              iconUrl={app.iconUrl}
                              themeColor={app.themeColor}
                              size="sm"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center justify-between gap-1.5">
                                <h3 className="truncate font-serif text-2xl leading-snug tracking-[-0.02em] text-ink transition-opacity duration-150 group-hover:opacity-80">
                                  {appName}
                                </h3>
                                <ArrowUpRight
                                  className="h-4 w-4 shrink-0 text-ink-muted transition-colors duration-150 group-hover:text-ink"
                                  aria-hidden="true"
                                />
                              </div>
                              <p className="line-clamp-2 text-sm leading-relaxed text-ink-secondary">
                                {app.tagline}
                              </p>
                              {statusLabel && (
                                <p className="text-xs font-medium text-ink-muted">
                                  {statusLabel}
                                </p>
                              )}
                            </div>
                          </Link>

                          <div className="flex items-center justify-between border-t border-hairline pt-3">
                            <span className="text-sm text-ink-muted">
                              {CATEGORY_META[app.category]?.label ?? "Other"}
                            </span>
                            <button
                              type="button"
                              disabled={isRemoving}
                              onClick={() => handleRemoveApp(list, appId)}
                              className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-sm font-medium text-ink-secondary transition-colors duration-150 hover:bg-subtle hover:text-ink disabled:opacity-55"
                            >
                              {isRemoving ? (
                                <Loader2
                                  className="h-3 w-3 animate-spin"
                                  aria-hidden="true"
                                />
                              ) : (
                                <X className="h-3 w-3" aria-hidden="true" />
                              )}
                              <span>Remove</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
