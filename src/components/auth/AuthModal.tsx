"use client";

import { useEffect } from "react";
import { X } from "lucide-react";
import { AuthForm } from "./AuthForm";
import { useAuth } from "./AuthProvider";

export function AuthModal() {
  const { authModalOpen, authModalMessage, closeAuthModal } = useAuth();

  useEffect(() => {
    if (!authModalOpen) {
      return;
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        closeAuthModal();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [authModalOpen, closeAuthModal]);

  if (!authModalOpen) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sign in to Open App Store"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          closeAuthModal();
        }
      }}
    >
      <div className="relative w-full max-w-md rounded-3xl border border-hairline-strong bg-surface p-7 shadow-2xl">
        <button
          type="button"
          onClick={closeAuthModal}
          aria-label="Close sign in dialog"
          className="absolute top-5 right-5 inline-flex h-8 w-8 items-center justify-center rounded-full border border-hairline text-ink-secondary transition-colors hover:bg-subtle hover:text-ink"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <AuthForm message={authModalMessage} onSuccess={closeAuthModal} />
      </div>
    </div>
  );
}
