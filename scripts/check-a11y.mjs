import { copyFile, rm } from "node:fs/promises";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2);
if (args.length !== 2 || args[0] !== "--page") throw new Error("Usage: npm run test:a11y -- --page <Orca browser page ID>");
const orca = process.env.ORCA_CLI_COMMAND || "orca";
const asset = "public/__pilot-axe.js";
await copyFile("node_modules/axe-core/axe.min.js", asset);
try {
  const expression = `(async () => {
    if (!["127.0.0.1", "localhost"].includes(location.hostname)) throw new Error("Accessibility checks require a local preview.");
    if (!window.axe) await new Promise((resolve,reject) => {
      const script = document.createElement("script"); script.src = "/__pilot-axe.js";
      script.onload = resolve; script.onerror = reject; document.head.appendChild(script);
    });
    const result = await axe.run(document, { runOnly: {type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]} });
    return {url: location.href, passes: result.passes.length, violations: result.violations.map(v => ({id:v.id, impact:v.impact, targets:v.nodes.map(n => n.target)}))};
  })()`;
  const receipt = JSON.parse(execFileSync(orca, ["eval", "--page", args[1], "--expression", expression, "--json"], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }));
  if (!receipt.ok) throw new Error(JSON.stringify(receipt.error));
  const result = typeof receipt.result.result === "string" ? JSON.parse(receipt.result.result) : receipt.result.result;
  console.log(JSON.stringify(result, null, 2));
  if (!Array.isArray(result.violations) || result.violations.length) process.exitCode = 1;
} finally { await rm(asset, { force: true }); }
