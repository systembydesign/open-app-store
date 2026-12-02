import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import { COLLECTIONS, userProfileUpdateSchema } from "@/types";

export interface UserIdentityLike {
  displayName?: string | null;
  email?: string | null;
  photoURL?: string | null;
}

/**
 * Resolves a valid 1..80 char display name for `users/{uid}` matching
 * Firestore security rules (`isValidUser`).
 */
export function resolveUserDisplayName(
  identity: UserIdentityLike,
  explicitDisplayName?: string,
): string {
  const candidates = [
    explicitDisplayName,
    identity.displayName,
    identity.email ? identity.email.split("@")[0] : null,
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string") {
      const trimmed = candidate.trim();
      if (trimmed.length > 0) {
        return trimmed.slice(0, 80);
      }
    }
  }

  return "Member";
}

/**
 * Returns a valid http(s) URL (<= 2048 chars) or null, matching Firestore
 * `isValidOptionalUrl`.
 */
export function sanitizePhotoUrl(url: string | null | undefined): string | null {
  if (typeof url !== "string") {
    return null;
  }
  const trimmed = url.trim();
  if (
    trimmed.length === 0 ||
    trimmed.length > 2048 ||
    (!trimmed.startsWith("https://") && !trimmed.startsWith("http://"))
  ) {
    return null;
  }
  return trimmed;
}

/**
 * Builds the validated profile fields for creating or updating `users/{uid}`.
 */
export function buildUserProfilePayload(
  identity: UserIdentityLike,
  explicitDisplayName?: string,
): { displayName: string; photoURL: string | null } {
  const displayName = resolveUserDisplayName(identity, explicitDisplayName);
  const photoURL = sanitizePhotoUrl(identity.photoURL);
  const parsed = userProfileUpdateSchema.safeParse({ displayName, photoURL });
  if (parsed.success) {
    return parsed.data;
  }
  return { displayName: "Member", photoURL: null };
}

/**
 * Upserts the signed-in user's profile document in `users/{uid}` while
 * respecting immutable fields (`createdAt`, `role`) in Firestore security rules.
 */
export async function upsertUserProfile(
  db: Firestore,
  user: User,
  explicitDisplayName?: string,
): Promise<void> {
  const userRef = doc(db, COLLECTIONS.USERS, user.uid);
  const payload = buildUserProfilePayload(user, explicitDisplayName);
  const snapshot = await getDoc(userRef);

  if (!snapshot.exists()) {
    await setDoc(userRef, {
      displayName: payload.displayName,
      photoURL: payload.photoURL,
      role: "user",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return;
  }

  await updateDoc(userRef, {
    displayName: payload.displayName,
    photoURL: payload.photoURL,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Extracts initials (up to 2 characters) for fallback avatar badges.
 */
export function getUserInitials(name: string | null | undefined): string {
  const cleaned = (name ?? "").trim();
  if (!cleaned) {
    return "M";
  }
  const parts = cleaned.split(/\s+/).filter(Boolean);
  const first = parts[0] ?? "";
  if (parts.length <= 1) {
    return first.slice(0, 2).toUpperCase() || "M";
  }
  const last = parts[parts.length - 1] ?? "";
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase() || "M";
}

/**
 * Converts Firebase Auth error codes into concise, user-friendly messages.
 */
export function formatAuthError(error: unknown): string {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";

  switch (code) {
    case "auth/invalid-credential":
    case "auth/wrong-password":
    case "auth/user-not-found":
      return "Invalid email or password. Please check your credentials and try again.";
    case "auth/invalid-email":
      return "Please enter a valid email address.";
    case "auth/email-already-in-use":
      return "An account with this email already exists. Try signing in instead.";
    case "auth/weak-password":
      return "Please choose a password with at least 6 characters.";
    case "auth/popup-closed-by-user":
    case "auth/cancelled-popup-request":
      return "Sign-in was canceled before completing.";
    case "auth/popup-blocked":
      return "Your browser blocked the sign-in popup. Please allow popups and try again.";
    case "auth/account-exists-with-different-credential":
      return "An account already exists with this email using a different sign-in provider.";
    case "auth/operation-not-allowed":
      return "This sign-in provider is not enabled in Firebase Authentication yet.";
    case "auth/too-many-requests":
      return "Too many attempts. Please wait a moment and try again.";
    case "auth/network-request-failed":
      return "Network error while contacting Firebase Auth. Please check your connection.";
    default:
      if (error instanceof Error && error.message) {
        return error.message;
      }
      return "Unable to complete authentication. Please try again.";
  }
}
