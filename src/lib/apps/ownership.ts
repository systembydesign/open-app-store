import type { AppRecord } from "@/types";

export function getOwnerLabel(app: Pick<AppRecord, "ownerVerifiedAt" | "importedFrom">) {
  if (app.ownerVerifiedAt) return { label: "Owner domain verified" as const, source: null };
  if (app.importedFrom) return { label: "Imported · owner unverified" as const, source: app.importedFrom };
  return null;
}
