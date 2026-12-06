import { createHash } from "node:crypto";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { getAdminDb } from "../src/lib/firebase/admin";
import { BATCH_ID, INDEX_URL, selectPilot, type PilotBatch, type RightsRegistry } from "../src/lib/fdroid/metadata";
import { assertPilotEmulator, importPilot } from "../src/lib/fdroid/store";

async function main() {
  assertPilotEmulator();
  const args = process.argv.slice(2);
  if (!(args.length === 0 || (args.length === 1 && args[0] === "--remove") || (args.length === 2 && args[0] === "--index-file"))) {
    throw new Error("Usage: npm run fdroid:pilot [--remove | --index-file path]");
  }
  const path = `.local/${BATCH_ID}.json`;
  let batch: PilotBatch;
  try { batch = JSON.parse(await readFile(path, "utf8")); }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT" || args.includes("--remove")) throw error;
    let bytes: Buffer;
    if (args[0] === "--index-file" && args[1]) bytes = await readFile(args[1]);
    else {
      const response = await fetch(INDEX_URL, { redirect: "error", signal: AbortSignal.timeout(120000) });
      if (!response.ok || !response.body) throw new Error(`Index fetch failed: ${response.status}`);
      const parts: Uint8Array[] = [];
      let size = 0;
      const reader = response.body.getReader();
      for (;;) {
        const { done, value: part } = await reader.read();
        if (done) break;
        size += part.length;
        if (size > 120 * 1024 * 1024) throw new Error("Index exceeded 120 MiB.");
        parts.push(part);
      }
      bytes = Buffer.concat(parts);
    }
    let rightsRegistry: RightsRegistry = {};
    try { rightsRegistry = JSON.parse(await readFile(".local/fdroid-rights-clearance.json", "utf8")); }
    catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    batch = selectPilot(JSON.parse(bytes.toString("utf8")), createHash("sha256").update(bytes).digest("hex"), rightsRegistry);
    await mkdir(".local", { recursive: true });
    await writeFile(path, `${JSON.stringify(batch, null, 2)}\n`, { flag: "wx" });
  }
  console.log(JSON.stringify({ batchId: BATCH_ID, ...await importPilot(getAdminDb(), batch, args.includes("--remove")), manifest: path }, null, 2));
}
main().catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; });
