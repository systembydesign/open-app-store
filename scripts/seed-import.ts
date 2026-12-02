import {
  formatSeedSummary,
  parseSeedCliArgs,
  runSeedImport,
  SeedCliHelpError,
} from "@/lib/seeder";

async function main(): Promise<void> {
  const options = parseSeedCliArgs(process.argv.slice(2));
  const summary = await runSeedImport(options);
  console.log(formatSeedSummary(summary));
}

main().catch((error: unknown) => {
  if (error instanceof SeedCliHelpError) {
    console.log(error.message);
    process.exit(0);
  }
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[seed:import] Error: ${message}`);
  process.exit(1);
});
