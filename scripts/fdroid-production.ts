import { createHash } from "node:crypto";
import { writeFile, mkdir } from "node:fs/promises";
import { getAdminDb } from "../src/lib/firebase/admin";
import { cutoff24Months, INDEX_URL, selectProduction } from "../src/lib/fdroid/metadata";
import { assertProductionTarget, importProduction, planProduction } from "../src/lib/fdroid/production";

async function main() {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const confirmAt = args.indexOf("--confirm-project");
  const confirmation = confirmAt >= 0 ? args[confirmAt + 1] : undefined;
  const allowed = args.filter((arg, index) => arg === "--apply" || arg === "--confirm-project" || index === confirmAt + 1);
  if (allowed.length !== args.length || (apply && !confirmation) || (!apply && confirmation)) {
    throw new Error("Usage: npm run fdroid:production [--apply --confirm-project <project-id>]. Default is dry-run.");
  }
  const response = await fetch(INDEX_URL, { redirect: "error", signal: AbortSignal.timeout(120000) });
  if (!response.ok || !response.body) throw new Error(`F-Droid index fetch failed: ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > 120 * 1024 * 1024) throw new Error("F-Droid index exceeded 120 MiB.");
  const index = JSON.parse(bytes.toString("utf8"));
  const batch = selectProduction(index, createHash("sha256").update(bytes).digest("hex"));
  const plan = planProduction(batch);
  const report = { mode: apply ? "apply" : "dry-run", indexUrl: INDEX_URL, indexTimestamp: batch.indexTimestamp,
    indexSha256: batch.indexSha256, cutoff: new Date(cutoff24Months(batch.indexTimestamp)).toISOString(),
    eligibleCount: plan.selected, selectedCount: plan.selected,
    selected: plan.candidates };
  if (!apply) {
    console.log(JSON.stringify(report, null, 2));
    return;
  }
  assertProductionTarget(process.env.FIREBASE_PROJECT_ID, confirmation);
  const result = await importProduction(getAdminDb(), batch);
  await mkdir(".local", { recursive: true });
  const auditPath = `.local/fdroid-production-${batch.indexSha256.slice(0, 12)}.json`;
  await writeFile(auditPath, `${JSON.stringify({ ...report, result, completedAt: new Date().toISOString() }, null, 2)}\n`, { flag: "wx" });
  console.log(JSON.stringify({ ...report, result, auditPath }, null, 2));
}
main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
