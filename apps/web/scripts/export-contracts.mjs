import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, "..");
const repoRoot = path.resolve(webRoot, "..", "..");
const outPath = path.join(repoRoot, "contracts", "evaluation_contracts.v1.json");

const server = await createServer({
  root: webRoot,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});

try {
  const mod = await server.ssrLoadModule("/src/data/evaluationContracts.ts");
  const bundle = mod.buildEvaluationContractBundle();
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const serialized = `${JSON.stringify(bundle, null, 2)}\n`;
  if (process.argv.includes("--check")) {
    const existing = fs.existsSync(outPath)
      ? fs.readFileSync(outPath, "utf8").replace(/\r\n/g, "\n")
      : "";
    if (existing !== serialized) {
      console.error(
        `Evaluation contract mismatch! Run 'npm run sync:contracts' to update ${outPath}.`,
      );
      process.exit(1);
    }
    console.log(
      `Evaluation contracts verified (${bundle.contracts.length} contracts across ${bundle.supportedConceptIds.join(", ")}).`,
    );
  } else {
    fs.writeFileSync(outPath, serialized, "utf8");
    console.log(
      `Exported ${bundle.contracts.length} evaluation contracts to ${outPath}`,
    );
  }
} finally {
  await server.close();
}
