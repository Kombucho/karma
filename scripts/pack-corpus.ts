/**
 * Packs seed/*.json and validation/*.json into .pack/<dir>.json.gz ({ fileName: text }) for the
 * deploy. src/lib/karma/corpus.ts reads these in production; one 7MB pack per function instead of
 * 900 loose files keeps Vercel function storage small. Runs before `next build` (npm run build).
 *
 *   npm run pack-corpus
 */
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const ROOT = process.cwd();
mkdirSync(path.join(ROOT, ".pack"), { recursive: true });

for (const dir of ["seed", "validation"]) {
  const files: Record<string, string> = {};
  for (const f of readdirSync(path.join(ROOT, dir))) {
    if (f.endsWith(".json")) files[f] = readFileSync(path.join(ROOT, dir, f), "utf8");
  }
  const raw = Buffer.from(JSON.stringify(files));
  const gz = gzipSync(raw, { level: 9 });
  writeFileSync(path.join(ROOT, ".pack", `${dir}.json.gz`), gz);
  console.log(`  ${dir}: ${Object.keys(files).length} files, ${(raw.length / 1e6).toFixed(1)}MB → ${(gz.length / 1e6).toFixed(1)}MB`);
}
