import { getAdminDb } from "@/lib/firebase/admin";
import { inspectModerationData, repairModerationData } from "@/lib/moderation/data-check";

const args = process.argv.slice(2).filter((arg) => arg !== "--");

async function main() {
  if (args.some((arg) => arg !== "--apply")) {
    throw new Error("Usage: npm run data:check -- [--apply]  (without --apply nothing is written)");
  }
  const apply = args.includes("--apply");
  const db = getAdminDb();
  const report = await inspectModerationData(db);
  console.log(JSON.stringify(report, null, 2));
  if (!apply) {
    console.log("Dry run: nothing was written. Re-run with --apply to create slug reservations and recompute ratings.");
    return;
  }
  await repairModerationData(db, report);
  console.log(`Applied: ${report.missingReservations.length} slug reservations, ${report.ratingMismatches.length} rating recalculations.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
