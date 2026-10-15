/**
 * Is the timed "sold into you" (engine/exit.ts) a better honesty signal than the old DUMP label?
 * Offline: validation/*.json + the trades cached by `npm run exit-timing` (.cache/trades). No network.
 *
 * For each signal, over callers with ≥ MIN timed calls:
 *   p, tau           base rate and between-caller spread (method of moments)
 *   split-half       odd vs even calls, Spearman-Brown corrected: does it persist within a caller?
 *   held-out         calls in time order; terciles on the early half's rate; in the later half,
 *                    the share of calls where the follower lost ≥50% in 24h, and the median follower return.
 *
 *   npx tsx scripts/measure-timing.ts
 */

import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { callerExit, type CallerAct, type WalletTrade } from "../src/lib/karma/engine/exit";

const DIR = path.join(process.cwd(), "validation");
const CACHE = path.join(process.cwd(), ".cache", "trades");
const MIN = 8;

type Call = { at: number; oldDump: boolean; act: CallerAct; ret: number | null; rug: boolean };

const callers: Call[][] = [];
const acts = new Map<string, number>();
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const d = JSON.parse(readFileSync(path.join(DIR, f), "utf8"));
  const tf = path.join(CACHE, `${d.wallet}.json`);
  if (!existsSync(tf)) continue;
  const trades: WalletTrade[] = JSON.parse(readFileSync(tf, "utf8"));
  if (!trades.length) continue;
  const reach = Math.min(...trades.map((t) => new Date(t.timestamp).getTime() / 1000));
  const byMint = new Map<string, WalletTrade[]>();
  for (const t of trades) byMint.set(t.mint, [...(byMint.get(t.mint) ?? []), t]);
  const seen = new Set<string>();
  const calls: Call[] = [];
  for (const t of (d.tokens ?? []).sort((a: { entry_time: number }, b: { entry_time: number }) => a.entry_time - b.entry_time)) {
    if (t.status !== "scored" || t.price_source !== "geckoterminal" || !t.entry_time || seen.has(t.mint)) continue;
    seen.add(t.mint);
    if (t.entry_time - 3600 < reach) continue;
    const ex = callerExit(byMint.get(t.mint) ?? [], t.entry_time, t);
    if (ex.act === "no_position") continue;
    acts.set(ex.act, (acts.get(ex.act) ?? 0) + 1);
    calls.push({
      at: t.entry_time,
      oldDump: t.dumped !== undefined ? !!t.dumped : t.label === "DUMP",
      act: ex.act,
      ret: t.copy_return_24h ?? null,
      rug: t.max_drop_from_peak_24h != null && t.max_drop_from_peak_24h <= -0.8,
    });
  }
  if (calls.length >= MIN) callers.push(calls);
}

const SIGNALS: Record<string, (c: Call) => boolean> = {
  "old DUMP label": (c) => c.oldDump,
  "sold_into (≤30 min, profit)": (c) => c.act === "sold_into",
  "sold_into or out_first": (c) => c.act === "sold_into" || c.act === "out_first",
  "rode it down (rug, caller rode)": (c) => c.rug && c.act === "rode",
};

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const median = (xs: number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  return v.length ? v[v.length >> 1] : NaN;
};
function pearson(a: number[], b: number[]) {
  const ma = mean(a), mb = mean(b);
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < a.length; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return num / Math.sqrt(da * db);
}

const out: Record<string, unknown> = { callers: callers.length, calls: callers.reduce((a, c) => a + c.length, 0), acts: Object.fromEntries(acts) };
console.log(`${callers.length} callers with ≥${MIN} timed calls, ${out.calls} calls`);
console.log(`what callers did: ${[...acts].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(" · ")}\n`);
const rows: Record<string, unknown>[] = [];
for (const [name, f] of Object.entries(SIGNALS)) {
  const rates = callers.map((c) => mean(c.map((x) => (f(x) ? 1 : 0))));
  const p = mean(callers.flatMap((c) => c.map((x) => (f(x) ? 1 : 0))));
  const noise = mean(callers.map((c) => (p * (1 - p)) / c.length));
  const tau = Math.sqrt(Math.max(0, mean(rates.map((r) => (r - p) ** 2)) - noise));
  const odd = callers.map((c) => mean(c.filter((_, i) => i % 2).map((x) => (f(x) ? 1 : 0))));
  const even = callers.map((c) => mean(c.filter((_, i) => !(i % 2)).map((x) => (f(x) ? 1 : 0))));
  const r = pearson(odd, even);
  const sb = (2 * r) / (1 + r);
  // Held-out: early half's rate → terciles → later half's follower harm.
  const split = callers.map((c) => {
    const h = c.length >> 1;
    const early = c.slice(0, h), late = c.slice(h);
    const lateRets = late.map((x) => x.ret).filter((x): x is number => x != null);
    return { rate: mean(early.map((x) => (f(x) ? 1 : 0))), harm: mean(lateRets.map((x) => (x <= -0.5 ? 1 : 0))), ret: median(lateRets), self: mean(late.map((x) => (f(x) ? 1 : 0))) };
  });
  const sorted = [...split].sort((a, b) => a.rate - b.rate);
  const t = Math.floor(sorted.length / 3);
  const low = sorted.slice(0, t), high = sorted.slice(-t);
  const row = {
    signal: name,
    p: +p.toFixed(3),
    tau: +tau.toFixed(3),
    split_half_sb: +sb.toFixed(2),
    later_harm_low: +mean(low.map((x) => x.harm)).toFixed(3),
    later_harm_high: +mean(high.map((x) => x.harm)).toFixed(3),
    later_ret_low: +median(low.map((x) => x.ret)).toFixed(3),
    later_ret_high: +median(high.map((x) => x.ret)).toFixed(3),
    later_same_low: +mean(low.map((x) => x.self)).toFixed(3),
    later_same_high: +mean(high.map((x) => x.self)).toFixed(3),
  };
  rows.push(row);
  console.log(`${name}`);
  console.log(`  p ${row.p}  tau ${row.tau}  split-half ${row.split_half_sb}`);
  console.log(`  held-out, low → high tercile: later follower lost ≥50% ${row.later_harm_low} → ${row.later_harm_high} · later median return ${row.later_ret_low} → ${row.later_ret_high} · does it again ${row.later_same_low} → ${row.later_same_high}`);
}
out.signals = rows;
writeFileSync(path.join(process.cwd(), ".cache", "timing-metrics.json"), JSON.stringify(out, null, 2));
