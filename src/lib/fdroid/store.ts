import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { BATCH_ID, fingerprint, validateBatch, type PilotBatch } from "./metadata";

export function assertPilotEmulator(): void {
  if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:8182" ||
    process.env.FIREBASE_PROJECT_ID !== "demo-fdroid-pilot") {
    throw new Error("Pilot writes require 127.0.0.1:8182 and demo-fdroid-pilot; cloud writes are disabled.");
  }
}

export async function importPilot(db: Firestore, batch: PilotBatch, remove = false) {
  assertPilotEmulator();
  validateBatch(batch);
  const manifest = db.collection("importBatches").doc(BATCH_ID);
  return db.runTransaction(async (tx) => {
    const previous = await tx.get(manifest);
    const existing = await tx.get(db.collection("apps"));
    if (remove && !previous.exists) throw new Error("Cannot remove an untracked batch.");
    if (previous.exists && previous.get("selectionHash") !== fingerprint(batch)) {
      throw new Error("Batch already pinned to another selection; no changes made.");
    }
    const byId = new Map(existing.docs.map((doc) => [doc.id, doc]));
    let created = 0, preserved = 0, removed = 0;
    for (const app of batch.apps) {
      const { id, ...record } = app;
      const payload = { ...record, createdAt: Timestamp.fromDate(new Date(String(app.createdAt))), updatedAt: Timestamp.fromDate(new Date(String(app.updatedAt))) };
      const sameId = byId.get(app.id);
      const matching = existing.docs.find((doc) => {
        const d = doc.data();
        return d.fdroid?.packageId === app.fdroid.packageId || d.fdroid?.sourceUrl === app.fdroid.sourceUrl ||
          [d.platforms?.android?.url, d.websiteUrl].some((url) => typeof url === "string" && url.replace(/\/$/, "") === app.fdroid.sourceUrl.replace(/\/$/, ""));
      });
      if (remove) {
        // Full equality protects claims, owner edits, moderation, reviews and timestamps.
        if (sameId && fingerprint(sameId.data()) === fingerprint(payload)) { tx.delete(sameId.ref); removed++; }
        else if (sameId) preserved++;
      } else if (sameId || matching) preserved++;
      else { tx.create(db.collection("apps").doc(id), payload); created++; }
    }
    tx.set(manifest, { batchId: BATCH_ID, selectionHash: fingerprint(batch), indexSha256: batch.indexSha256,
      packageIds: batch.apps.map((app) => app.fdroid.packageId), state: remove ? "removed-unedited" : "imported" });
    return { created, preserved, removed, selected: batch.apps.length };
  });
}
