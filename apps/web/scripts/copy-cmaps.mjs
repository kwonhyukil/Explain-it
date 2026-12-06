import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const rootCmaps = path.resolve(here, "../../../node_modules/pdfjs-dist/cmaps");
const localCmaps = path.resolve(here, "../node_modules/pdfjs-dist/cmaps");
const srcDir = fs.existsSync(rootCmaps) ? rootCmaps : localCmaps;
const destDir = path.resolve(here, "../public/pdfjs/cmaps");

if (!fs.existsSync(srcDir)) {
  console.warn("[copy-cmaps] pdfjs-dist cmaps directory not found; skipping.");
  process.exit(0);
}

fs.mkdirSync(destDir, { recursive: true });
let copied = 0;
for (const entry of fs.readdirSync(srcDir)) {
  if (!entry.endsWith(".bcmap")) continue;
  const from = path.join(srcDir, entry);
  const to = path.join(destDir, entry);
  if (!fs.existsSync(to)) {
    fs.copyFileSync(from, to);
    copied += 1;
  }
}
if (copied > 0) {
  console.log(`[copy-cmaps] Synced ${copied} PDF.js CMap files for offline CJK support.`);
}
