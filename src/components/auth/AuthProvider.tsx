"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  createUserWithEmailAndPassword,
  GithubAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from "firebase/auth";
import {
  getFirebaseAuth,
  getFirebaseDb,
  isFirebaseClientConfigured,
} from "@/lib/firebase/client";
import { resolveUserDisplayName, upsertUserProfile } from "@/lib/auth";
import { AuthModal } from "./AuthModal";

export interface AuthContextValue {
  user: User | null;
  loading: boolean;
  isAdmin: boolean;
  isConfigured: boolean;
  authModalOpen: boolean;
  authModalMessage: string | null;
  openAuthModal: (message?: string) => void;
  closeAuthModal: () => void;
  signInWithGithub: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    email: string,
    password: string,
    displayName: string,
  ) => Promise<void>;
  signOut: () => Promise<void>;
  getIdToken: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const isConfigured = isFirebaseClientConfigured();
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(isConfigured);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [authModalOpen, setAuthModalOpen] = useState<boolean>(false);
  const [authModalMessage, setAuthModalMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isConfigured) {
      return;
    }

    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    try {
      const auth = getFirebaseAuth();
      unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
        if (cancelled) {
          return;
        }
        setUser(nextUser);

        if (!nextUser) {
          setIsAdmin(false);
          setLoading(false);
          return;
        }

        try {
          const tokenResult = await nextUser.getIdTokenResult();
          if (!cancelled) {
            setIsAdmin(Boolean(tokenResult.claims.admin));
          }
        } catch {
          if (!cancelled) {
            setIsAdmin(false);
          }
        }

        try {
          const db = getFirebaseDb();
          await upsertUserProfile(db, nextUser);
        } catch (error) {
          if (process.env.NODE_ENV !== "production") {
            console.warn(
              "[open-app-store] Could not sync user profile document:",
              error instanceof Error ? error.message : String(error),
            );
          }
        }

        if (!cancelled) {
          setLoading(false);
        }
      });
    } catch (error) {
      if (process.env.NODE_ENV !== "production") {
        console.warn(
          "[open-app-store] Firebase Auth initialization skipped:",
          error instanceof Error ? error.message : String(error),
        );
      }
      queueMicrotask(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    }

    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [isConfigured]);

  const openAuthModal = useCallback((message?: string) => {
    setAuthModalMessage(message ?? null);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setAuthModalMessage(null);
  }, []);

  const ensureConfigured = useCallback(() => {
    if (!isConfigured) {
      throw new Error(
        "Firebase Authentication is not configured in this environment.",
      );
    }
  }, [isConfigured]);

  const signInWithGithub = useCallback(async () => {
    ensureConfigured();
    const auth = getFirebaseAuth();
    const provider = new GithubAuthProvider();
    const credential = await signInWithPopup(auth, provider);
    try {
      await upsertUserProfile(getFirebaseDb(), credential.user);
    } catch {
      // Non-fatal; onAuthStateChanged also attempts sync.
    }
  }, [ensureConfigured]);

  const signInWithGoogle = useCallback(async () => {
    ensureConfigured();
    const auth = getFirebaseAuth();
    const provider = new GoogleAuthProvider();
    const credential = await signInWithPopup(auth, provider);
    try {
      await upsertUserProfile(getFirebaseDb(), credential.user);
    } catch {
      // Non-fatal; onAuthStateChanged also attempts sync.
    }
  }, [ensureConfigured]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      ensureConfigured();
      const auth = getFirebaseAuth();
      const credential = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password,
      );
      try {
        await upsertUserProfile(getFirebaseDb(), credential.user);
      } catch {
        // Non-fatal.
      }
    },
    [ensureConfigured],
  );

  const signUpWithEmail = useCallback(
    async (email: string, password: string, displayName: string) => {
      ensureConfigured();
      const auth = getFirebaseAuth();
      const credential = await createUserWithEmailAndPassword(
        auth,
        email.trim(),
        password,
      );
      const resolvedName = resolveUserDisplayName(
        { email: credential.user.email },
        displayName,
      );
      await updateProfile(credential.user, { displayName: resolvedName });
      // The server reads the public name from the token, so refresh its claims.
      await credential.user.getIdToken(true);
      try {
        await upsertUserProfile(getFirebaseDb(), credential.user, resolvedName);
      } catch {
        // Non-fatal.
      }
    },
    [ensureConfigured],
  );

  const signOut = useCallback(async () => {
    if (!isConfigured) {
      setUser(null);
      setIsAdmin(false);
      return;
    }
    const auth = getFirebaseAuth();
    await firebaseSignOut(auth);
  }, [isConfigured]);

  const getIdToken = useCallback(async (): Promise<string | null> => {
    if (!user) {
      return null;
    }
    return user.getIdToken();
  }, [user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      isAdmin,
      isConfigured,
      authModalOpen,
      authModalMessage,
      openAuthModal,
      closeAuthModal,
      signInWithGithub,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      signOut,
      getIdToken,
    }),
    [
      user,
      loading,
      isAdmin,
      isConfigured,
      authModalOpen,
      authModalMessage,
      openAuthModal,
      closeAuthModal,
      signInWithGithub,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      signOut,
      getIdToken,
    ],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      <AuthModal />
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
