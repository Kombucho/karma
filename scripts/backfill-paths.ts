/**
 * Add the first-hour minute path (engine/first-hour.ts) to every settled call on file that lacks one.
 * One GeckoTerminal request per call at the paid key's pace (~250/min). Resumable: calls that have a path are skipped.
 *
 *   npx tsx scripts/backfill-paths.ts
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { FileCache } from "../src/lib/karma/cache";
import { firstHourPath } from "../src/lib/karma/engine/first-hour";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const DIR = path.join(process.cwd(), "validation");
type Tok = { mint: string; status: string; price_source?: string; entry_time?: number; pools?: string[]; market_price_at_entry?: number | null; entry_price?: number | null; path_1m?: Array<number | null> };

async function main() {
  const cache = new FileCache();
  const files = readdirSync(DIR).filter((x) => x.endsWith(".json"));
  let done = 0, miss = 0, todo = 0;
  for (const [i, f] of files.entries()) {
    const full = path.join(DIR, f);
    const d = JSON.parse(readFileSync(full, "utf8"));
    let changed = false;
    for (const t of (d.tokens ?? []) as Tok[]) {
      if (t.status !== "scored" || t.price_source !== "geckoterminal" || !t.entry_time || t.path_1m || !t.pools?.length) continue;
      todo++;
      const entry = t.market_price_at_entry ?? t.entry_price ?? 0;
      const p = await firstHourPath(t.pools[0], t.mint, t.entry_time, entry, cache).catch(() => null);
      if (p) { t.path_1m = p; changed = true; done++; } else miss++;
    }
    if (changed) writeFileSync(full, JSON.stringify(d, null, 2));
    if (i % 25 === 0) console.log(`  ${i + 1}/${files.length} wallets · ${done} paths · ${miss} without candles`);
  }
  console.log(`\n${todo} calls needed a path: ${done} added, ${miss} had no 1m candles`);
}
main().catch((e) => { console.error(e); process.exit(1); });
