/**
 * Every call by every caller on file, keyed by coin: seed/coin-calls.json.
 *
 * pump.fun's `callout/coin/{mint}` returns a coin's first 100 callouts and ignores paging (limit is capped at
 * 100, offset/cursor are ignored), so on a busy older coin the latest callers never show. This index fills that
 * in from the callers we have already scored.
 *
 *   npm run coin-calls
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const DIR = path.join(process.cwd(), "validation");
const OUT = path.join(process.cwd(), "seed", "coin-calls.json");

const calls: Record<string, Array<[string, number]>> = {};
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const d = JSON.parse(readFileSync(path.join(DIR, f), "utf8"));
  if (d.kind === "apes") continue; // buys, not public calls
  for (const t of d.tokens ?? []) {
    if (!t.mint || !t.entry_time) continue;
    (calls[t.mint] ??= []).push([d.wallet, t.entry_time]);
  }
}
for (const m of Object.keys(calls)) calls[m].sort((a, b) => b[1] - a[1]);
writeFileSync(OUT, JSON.stringify({ generated_at: new Date().toISOString(), calls }));
console.log(`${Object.keys(calls).length} coins, ${Object.values(calls).reduce((a, c) => a + c.length, 0)} calls → seed/coin-calls.json`);
