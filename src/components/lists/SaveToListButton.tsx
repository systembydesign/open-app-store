"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Bookmark, Check, Loader2, Plus } from "lucide-react";
import { useAuth } from "@/components/auth/AuthProvider";
import {
  countListsContainingApp,
  createFavoriteList,
  subscribeUserFavoriteLists,
  toggleAppInListIds,
  updateFavoriteListApps,
  validateFavoriteListName,
} from "@/lib/lists";
import type { FavoriteList } from "@/types";

interface SaveToListButtonProps {
  appId: string;
  appName: string;
}

export function SaveToListButton({ appId, appName }: SaveToListButtonProps) {
  const { user, openAuthModal } = useAuth();
  const [open, setOpen] = useState(false);
  const [listsState, setListsState] = useState<{
    ownerId: string | null;
    items: FavoriteList[];
  }>({ ownerId: null, items: [] });
  const [busyListId, setBusyListId] = useState<string | null>(null);
  const [newListName, setNewListName] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const lists =
    user && listsState.ownerId === user.uid ? listsState.items : [];
  const loadingLists = Boolean(user && listsState.ownerId !== user.uid);
  const isOpen = Boolean(user) && open;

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

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const savedCount = countListsContainingApp(lists, appId);

  function handleTriggerClick() {
    if (!user) {
      openAuthModal(`Sign in to save ${appName} to your personal favorite lists.`);
      return;
    }
    setError(null);
    setOpen((prev) => !prev);
  }

  async function handleToggleList(list: FavoriteList) {
    setError(null);
    setBusyListId(list.id);
    try {
      const nextAppIds = toggleAppInListIds(list.appIds, appId);
      await updateFavoriteListApps(list.id, nextAppIds);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not update favorite list.",
      );
    } finally {
      setBusyListId(null);
    }
  }

  async function handleCreateList(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) {
      return;
    }
    setError(null);

    const validation = validateFavoriteListName(newListName);
    if (!validation.valid || !validation.value) {
      setError(validation.error ?? "Please enter a list name.");
      return;
    }

    setCreating(true);
    try {
      await createFavoriteList(user.uid, validation.value, [appId]);
      setNewListName("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not create favorite list.",
      );
    } finally {
      setCreating(false);
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleTriggerClick}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-medium transition-colors ${
          savedCount > 0
            ? "border-accent bg-accent text-accent-foreground hover:opacity-90"
            : "border-hairline-strong bg-surface text-ink hover:bg-subtle"
        }`}
      >
        <Bookmark
          className={`h-3.5 w-3.5 ${savedCount > 0 ? "fill-current" : ""}`}
          aria-hidden="true"
        />
        <span>
          {savedCount > 0
            ? `Saved in ${savedCount} ${savedCount === 1 ? "list" : "lists"}`
            : "Save to List"}
        </span>
      </button>

      {isOpen && user && (
        <div
          role="dialog"
          aria-label={`Save ${appName} to favorite lists`}
          className="absolute right-0 z-30 mt-2 w-80 rounded-2xl border border-hairline-strong bg-surface p-4 shadow-xl"
        >
          <div className="mb-3 flex items-center justify-between border-b border-hairline pb-2.5">
            <h3 className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-muted">
              Save to List
            </h3>
            <Link
              href="/lists"
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
            >
              Manage lists →
            </Link>
          </div>

          {error && (
            <p
              role="alert"
              className="mb-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </p>
          )}

          {loadingLists ? (
            <div className="flex items-center justify-center py-6 text-xs text-ink-muted">
              <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              Loading your lists…
            </div>
          ) : lists.length === 0 ? (
            <p className="py-3 text-xs leading-relaxed text-ink-secondary">
              You don&apos;t have any lists yet. Create one below (e.g.{" "}
              <em>Favorites</em>, <em>Daily Tools</em>, or <em>Design</em>).
            </p>
          ) : (
            <ul className="max-h-52 space-y-1 overflow-y-auto pr-0.5">
              {lists.map((list) => {
                const isSaved = list.appIds.includes(appId);
                const isBusy = busyListId === list.id;
                return (
                  <li key={list.id}>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleList(list)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left text-sm transition-colors hover:bg-subtle disabled:opacity-60"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                            isSaved
                              ? "border-accent bg-accent text-accent-foreground"
                              : "border-hairline-strong bg-canvas"
                          }`}
                        >
                          {isBusy ? (
                            <Loader2 className="h-2.5 w-2.5 animate-spin" />
                          ) : isSaved ? (
                            <Check className="h-3 w-3" />
                          ) : null}
                        </span>
                        <span className="truncate text-ink">{list.name}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-ink-muted">
                        {list.appIds.length}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <form
            onSubmit={handleCreateList}
            className="mt-3 flex items-center gap-2 border-t border-hairline pt-3"
          >
            <input
              type="text"
              value={newListName}
              onChange={(event) => setNewListName(event.target.value)}
              maxLength={80}
              placeholder="New list name…"
              aria-label="New list name"
              className="h-9 min-w-0 flex-1 rounded-xl border border-hairline-strong bg-canvas px-3 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              disabled={creating || !newListName.trim()}
              className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-accent px-3 text-xs font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {creating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Create</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
