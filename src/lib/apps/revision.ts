import { createHash } from "node:crypto";
import { APP_CONTENT_FIELDS, stableStringify } from "./content";

/**
 * Identifies exactly what an admin reviewed. Derived from the stored content on
 * the server, so a client-chosen `updatedAt` cannot disguise a change.
 */
export function appRevision(data: Record<string, unknown>): string {
  const reviewed = [...APP_CONTENT_FIELDS, "ownerId", "status"].map((field) => data[field] ?? null);
  return createHash("sha256").update(stableStringify(reviewed)).digest("hex");
}

export const STALE_REVISION_MESSAGE =
  "This listing changed since you loaded it. Review the latest version and try again.";
