import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { validateBatch, type PilotBatch } from "./metadata";

/** Fail closed unless the operator explicitly names the intended cloud project. */
export function assertProductionTarget(projectId: string | undefined, confirmation: string | undefined): void {
  if (!projectId || !confirmation || projectId !== confirmation || process.env.FIRESTORE_EMULATOR_HOST) {
    throw new Error("Production import requires FIREBASE_PROJECT_ID to match --confirm-project and no emulator host.");
  }
  if (projectId.startsWith("demo-") || projectId.includes("emulator")) throw new Error("A demo or emulator project cannot be a production target.");
}

export type ProductionPlan = { selected: number; candidates: { id: string; packageId: string; name: string }[] };
export function planProduction(batch: PilotBatch): ProductionPlan {
  validateBatch(batch, null);
  return { selected: batch.apps.length, candidates: batch.apps.map(({ id, fdroid, name }) => ({ id, packageId: fdroid.packageId, name })) };
}

/** Each create is its own transaction so retries after interruption safely skip prior creates. */
export async function importProduction(db: Firestore, batch: PilotBatch) {
  validateBatch(batch, null);
  let created = 0, preserved = 0;
  const existing = await db.collection("apps").get();
  const docs = existing.docs;
  for (const app of batch.apps) {
    const sameId = docs.find((doc) => doc.id === app.id);
    const duplicate = docs.find((doc) => {
      const data = doc.data();
      return data.fdroid?.packageId === app.fdroid.packageId || data.fdroid?.sourceUrl === app.fdroid.sourceUrl ||
        [data.platforms?.android?.url, data.websiteUrl].some((url) => typeof url === "string" && url.replace(/\/$/, "") === app.fdroid.sourceUrl.replace(/\/$/, ""));
    });
    if (sameId || duplicate) { preserved++; continue; }
    const { id, ...record } = app;
    const payload = { ...record, createdAt: Timestamp.fromDate(new Date(String(app.createdAt))), updatedAt: Timestamp.fromDate(new Date(String(app.updatedAt))) };
    try {
      await db.runTransaction(async (tx) => tx.create(db.collection("apps").doc(id), payload));
      created++;
      docs.push({ id, data: () => payload } as never);
    } catch (error) {
      // Another writer may have created the ID after our snapshot. Never update it.
      const current = await db.collection("apps").doc(id).get();
      if (!current.exists) throw error;
      preserved++;
    }
  }
  return { selected: batch.apps.length, created, preserved };
}
