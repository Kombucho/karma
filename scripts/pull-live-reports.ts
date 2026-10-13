/**
 * Fold the live-scored wallets (every wallet a visitor looked up, stored in Supabase by /api/callouts) into
 * validation/, so the next `npm run leaderboard` ranks them with the rest. A stored report only replaces a
 * file when it was computed later; the file's pump.fun identity block is kept.
 *
 *   npm run pull-live            # dry-run: count what would change
 *   npm run pull-live -- --write # write validation/*.json, then run `npm run leaderboard`
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const VALIDATION_DIR = path.join(process.cwd(), "validation");

async function main() {
  const { listStoredCallerReports } = await import("../src/lib/karma/caller-store");
  const write = process.argv.includes("--write");
  const stored = await listStoredCallerReports();
  let added = 0, updated = 0, older = 0;

  for (const r of stored) {
    const file = path.join(VALIDATION_DIR, `${r.wallet}.json`);
    const existing = await readFile(file, "utf8").then((s) => JSON.parse(s), () => null);
    if (existing && existing.computed_at >= r.computed_at) { older++; continue; }
    if (existing) updated++; else added++;
    if (write) {
      const merged = existing?.identity && !r.identity ? { ...r, identity: existing.identity } : r;
      await writeFile(file, JSON.stringify(merged, null, 2));
    }
  }

  console.log(`  ${stored.length} live reports · ${added} new wallets · ${updated} newer than the file · ${older} already current`);
  console.log(write ? "  ✓ written — now run: npm run leaderboard" : "  (dry-run — pass --write to apply)");
}

main().catch((e) => { console.error(e); process.exit(1); });
