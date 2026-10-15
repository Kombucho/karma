/**
 * Do pump crews exist? A crew here is a set of wallets that keeps getting into coins shortly before they run.
 * If one does, "they just got in" is a signal; if not, there is nothing to build on.
 *
 * Test: coins from the graded corpus, split by what happened after the first call on file:
 *   ran   peak ≥2× the call price inside 24h
 *   died  never reached 1.2× and fell ≥80% from its peak
 * For each, every buyer in the 2h before the call (pump.fun's swap feed, cached). A wallet that turns up early in
 * several coins that ran and few that died is a candidate; pairs that turn up together in 3+ runs are crew seeds.
 * With equal samples, luck puts a wallet's run share near 50%; a real crew sits far above it.
 *
 *   npm run pump-crews                    # 150 + 150 coins → seed/pump_crews.json
 *   CREW_COINS=60 npm run pump-crews      # quicker read
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { FileCache } from "../src/lib/karma/cache";
import { SolanaRpc } from "../src/lib/karma/sources/solana";
import { tradesBetween } from "../src/lib/karma/side-wallets";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const DIR = path.join(process.cwd(), "validation");
const OUT = path.join(process.cwd(), "seed", "pump_crews.json");
const N = Number(process.env.CREW_COINS ?? 150);
const PRE_S = 2 * 3600;
const MIN_RUNS = 3;

type Coin = { mint: string; symbol: string | null; at: number; peak: number; ran: boolean };

function sample(): { ran: Coin[]; died: Coin[]; callers: Set<string> } {
  const first = new Map<string, Coin>();
  const callers = new Set<string>();
  for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
    const d = JSON.parse(readFileSync(path.join(DIR, f), "utf8"));
    callers.add(d.wallet);
    for (const t of d.tokens ?? []) {
      if (t.status !== "scored" || !t.entry_time || t.copy_peak_multiple == null) continue;
      const ran = t.copy_peak_multiple >= 2;
      const died = t.copy_peak_multiple < 1.2 && (t.max_drop_from_peak_24h ?? 0) <= -0.8;
      if (!ran && !died) continue;
      const prev = first.get(t.mint);
      if (!prev || t.entry_time < prev.at) first.set(t.mint, { mint: t.mint, symbol: t.symbol ?? null, at: t.entry_time, peak: t.copy_peak_multiple, ran });
    }
  }
  // Newest first: the swap feed and the wallets are freshest there.
  const all = [...first.values()].sort((a, b) => b.at - a.at);
  return { ran: all.filter((c) => c.ran).slice(0, N), died: all.filter((c) => !c.ran).slice(0, N), callers };
}

async function main() {
  const { ran, died, callers } = sample();
  console.log(`${ran.length} coins that ran, ${died.length} that died`);
  const cache = new FileCache();
  const rpc = SolanaRpc.fromEnv(cache);
  const slot = await rpc.call<number>("getSlot", [{ commitment: "confirmed" }]);
  const anchor = { slot, at: Math.floor(Date.now() / 1000) };

  const early = new Map<string, Set<string>>(); // coin → early buyers
  const coins = [...ran, ...died];
  for (const [i, c] of coins.entries()) {
    const tr = await tradesBetween(c.mint, c.at - PRE_S, c.at, anchor, cache).catch(() => null);
    if (!tr) continue;
    early.set(c.mint, new Set(tr.filter((t) => t.buy && !callers.has(t.wallet)).map((t) => t.wallet)));
    if (i % 20 === 0) console.log(`  ${i + 1}/${coins.length} coins read`);
  }

  const runSet = new Set(ran.map((c) => c.mint));
  const tally = new Map<string, { runs: string[]; deaths: string[] }>();
  for (const [mint, ws] of early) {
    for (const w of ws) {
      const e = tally.get(w) ?? { runs: [], deaths: [] };
      (runSet.has(mint) ? e.runs : e.deaths).push(mint);
      tally.set(w, e);
    }
  }
  const readRan = ran.filter((c) => early.has(c.mint)).length;
  const readDied = died.filter((c) => early.has(c.mint)).length;
  const base = readRan / Math.max(1, readRan + readDied);

  // Wallets early in 3+ runs, by run share.
  const wallets = [...tally]
    .filter(([, e]) => e.runs.length >= MIN_RUNS)
    .map(([wallet, e]) => ({ wallet, runs: e.runs.length, deaths: e.deaths.length, share: e.runs.length / (e.runs.length + e.deaths.length) }))
    .sort((a, b) => b.runs - a.runs || b.share - a.share);
  const repeat = [...tally].filter(([, e]) => e.runs.length + e.deaths.length >= 3);
  const repeatShare = repeat.reduce((a, [, e]) => a + e.runs.length, 0) / Math.max(1, repeat.reduce((a, [, e]) => a + e.runs.length + e.deaths.length, 0));

  // Crew seeds: pairs of those wallets early together in 3+ runs.
  const strong = wallets.filter((w) => w.share >= 0.75);
  const pairs: Array<{ a: string; b: string; together: string[] }> = [];
  for (let i = 0; i < strong.length; i++) {
    for (let j = i + 1; j < strong.length; j++) {
      const A = new Set(tally.get(strong[i].wallet)!.runs);
      const together = tally.get(strong[j].wallet)!.runs.filter((m) => A.has(m));
      if (together.length >= MIN_RUNS) pairs.push({ a: strong[i].wallet, b: strong[j].wallet, together });
    }
  }

  console.log(`\nread ${readRan} runs + ${readDied} deaths; base run share ${(base * 100).toFixed(0)}%`);
  console.log(`${tally.size} distinct early buyers; ${repeat.length} early in 3+ coins, run share ${(repeatShare * 100).toFixed(0)}%`);
  console.log(`${wallets.length} early in ${MIN_RUNS}+ runs; ${strong.length} of them at ≥75% runs; ${pairs.length} pairs together in ${MIN_RUNS}+ runs`);
  for (const w of wallets.slice(0, 15)) console.log(`  ${w.wallet}  runs ${w.runs}  deaths ${w.deaths}  (${(w.share * 100).toFixed(0)}%)`);
  writeFileSync(OUT, JSON.stringify({ generated_at: new Date().toISOString(), window_s: PRE_S, read: { ran: readRan, died: readDied }, base, wallets, pairs }, null, 2));
  console.log(`→ seed/pump_crews.json`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
