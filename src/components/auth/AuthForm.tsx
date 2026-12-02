"use client";

import { useState, type FormEvent } from "react";
import { Loader2, Mail } from "lucide-react";
import { formatAuthError } from "@/lib/auth";
import { useAuth } from "./AuthProvider";

interface AuthFormProps {
  message?: string | null;
  onSuccess?: () => void;
}

type AuthMode = "signin" | "signup";

export function AuthForm({ message, onSuccess }: AuthFormProps) {
  const {
    isConfigured,
    signInWithGithub,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
  } = useAuth();

  const [mode, setMode] = useState<AuthMode>("signin");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isBusy = submitting !== null;

  async function handleProviderSignIn(provider: "github" | "google") {
    setError(null);
    setSubmitting(provider);
    try {
      if (provider === "github") {
        await signInWithGithub();
      } else {
        await signInWithGoogle();
      }
      onSuccess?.();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(null);
    }
  }

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!email.trim() || !password) {
      setError("Please enter your email and password.");
      return;
    }

    if (mode === "signup" && !displayName.trim()) {
      setError("Please enter a display name for your profile.");
      return;
    }

    setSubmitting("email");
    try {
      if (mode === "signin") {
        await signInWithEmail(email, password);
      } else {
        await signUpWithEmail(email, password, displayName);
      }
      onSuccess?.();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setSubmitting(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-ink-muted">
          Account
        </p>
        <h2 className="font-serif text-3xl font-normal tracking-tight text-ink">
          {mode === "signin" ? "Welcome back" : "Create your account"}
        </h2>
        <p className="text-sm leading-relaxed text-ink-secondary">
          {message ||
            "Sign in to curate personal favorite lists and share ratings & reviews."}
        </p>
      </div>

      {!isConfigured && (
        <div
          role="status"
          className="rounded-2xl border border-hairline-strong bg-subtle px-4 py-3 text-xs leading-relaxed text-ink-secondary"
        >
          Firebase client credentials are not configured in this environment.
          Configure <code className="font-mono">NEXT_PUBLIC_FIREBASE_*</code>{" "}
          variables or enable emulators to sign in.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs leading-relaxed text-red-700 dark:text-red-300"
        >
          {error}
        </div>
      )}

      {/* OAuth Providers */}
      <div className="grid gap-2.5 sm:grid-cols-2">
        <button
          type="button"
          disabled={!isConfigured || isBusy}
          onClick={() => handleProviderSignIn("github")}
          className="inline-flex h-11 items-center justify-center gap-2.5 rounded-full border border-hairline-strong bg-surface px-4 text-sm font-medium text-ink transition-colors hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-55"
        >
          {submitting === "github" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-4 w-4 fill-current"
            >
              <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.71 1.26 3.37.96.1-.75.4-1.26.73-1.55-2.56-.29-5.25-1.28-5.25-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.05 11.05 0 0 1 5.79 0c2.21-1.49 3.18-1.18 3.18-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.43-2.69 5.4-5.26 5.69.41.36.78 1.07.78 2.15 0 1.55-.01 2.8-.01 3.18 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
            </svg>
          )}
          <span>GitHub</span>
        </button>

        <button
          type="button"
          disabled={!isConfigured || isBusy}
          onClick={() => handleProviderSignIn("google")}
          className="inline-flex h-11 items-center justify-center gap-2.5 rounded-full border border-hairline-strong bg-surface px-4 text-sm font-medium text-ink transition-colors hover:bg-subtle disabled:cursor-not-allowed disabled:opacity-55"
        >
          {submitting === "google" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="h-4 w-4"
            >
              <path
                fill="currentColor"
                d="M21.35 11.1H12v2.98h5.35c-.23 1.25-.94 2.31-2 3.02v2.5h3.24c1.9-1.75 2.99-4.33 2.99-7.37 0-.7-.06-1.38-.23-2.13Z"
              />
              <path
                fill="currentColor"
                d="M12 22c2.7 0 4.96-.9 6.62-2.4l-3.24-2.5c-.9.6-2.05.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.07v2.58A10 10 0 0 0 12 22Z"
              />
              <path
                fill="currentColor"
                d="M6.41 13.94A5.99 5.99 0 0 1 6.1 12c0-.67.11-1.32.31-1.94V7.48H3.07A10 10 0 0 0 2 12c0 1.61.39 3.14 1.07 4.52l3.34-2.58Z"
              />
              <path
                fill="currentColor"
                d="M12 5.94c1.47 0 2.79.5 3.83 1.5l2.87-2.87C16.95 2.94 14.7 2 12 2a10 10 0 0 0-8.93 5.48l3.34 2.58C7.2 7.7 9.4 5.94 12 5.94Z"
              />
            </svg>
          )}
          <span>Google</span>
        </button>
      </div>

      <div className="relative flex items-center justify-center">
        <div className="h-px w-full bg-hairline" />
        <span className="absolute bg-surface px-3 font-mono text-[11px] uppercase tracking-wider text-ink-muted">
          or with email
        </span>
      </div>

      {/* Mode Switcher */}
      <div
        role="tablist"
        aria-label="Email authentication mode"
        className="grid grid-cols-2 rounded-full border border-hairline bg-canvas p-1 text-xs font-medium"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === "signin"}
          onClick={() => {
            setMode("signin");
            setError(null);
          }}
          className={`rounded-full py-1.5 transition-colors ${
            mode === "signin"
              ? "bg-surface text-ink shadow-xs"
              : "text-ink-secondary hover:text-ink"
          }`}
        >
          Sign in
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "signup"}
          onClick={() => {
            setMode("signup");
            setError(null);
          }}
          className={`rounded-full py-1.5 transition-colors ${
            mode === "signup"
              ? "bg-surface text-ink shadow-xs"
              : "text-ink-secondary hover:text-ink"
          }`}
        >
          Create account
        </button>
      </div>

      <form onSubmit={handleEmailSubmit} className="space-y-4">
        {mode === "signup" && (
          <div className="space-y-1.5">
            <label
              htmlFor="auth-display-name"
              className="block text-xs font-medium text-ink-secondary"
            >
              Display name
            </label>
            <input
              id="auth-display-name"
              type="text"
              autoComplete="name"
              maxLength={80}
              required
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="Ada Lovelace"
              className="h-10 w-full rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
          </div>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="auth-email"
            className="block text-xs font-medium text-ink-secondary"
          >
            Email address
          </label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="you@example.com"
            className="h-10 w-full rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="auth-password"
            className="block text-xs font-medium text-ink-secondary"
          >
            Password
          </label>
          <input
            id="auth-password"
            type="password"
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            minLength={6}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="••••••••"
            className="h-10 w-full rounded-xl border border-hairline-strong bg-canvas px-3.5 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
          />
        </div>

        <button
          type="submit"
          disabled={!isConfigured || isBusy}
          className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-full bg-accent px-5 text-sm font-medium text-accent-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-55"
        >
          {submitting === "email" ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <Mail className="h-4 w-4" aria-hidden="true" />
          )}
          <span>{mode === "signin" ? "Sign in with Email" : "Create account"}</span>
        </button>
      </form>
    </div>
  );
}
