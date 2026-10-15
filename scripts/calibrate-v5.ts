/**
 * v5 priors: base rate, between-wallet spread (tau) and split-half reliability for the two axes.
 *   honesty  sold into you (timed: half the bag out ≤30 min after the call, at a profit; DUMP label)
 *   money    bad for the follower (no-window collapse, negative 24h return, or the call went quiet) vs a 2× shot
 * Same method as `npm run calibrate`: wallets with ≥3 settled calls for p/tau, ≥12 for the split-half.
 *
 *   npx tsx scripts/calibrate-v5.ts
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { hadTwoXShot, isBadForFollower, isDumped, isQuiet, isRuggedForTrust } from "../src/lib/karma/engine/rules";

type T = Parameters<typeof isBadForFollower>[0] & { mint: string; status: string; entry_time?: number | null; dumped?: boolean };
const DIR = path.join(process.cwd(), "validation");
const wallets: T[][] = [];
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const d = JSON.parse(readFileSync(path.join(DIR, f), "utf8"));
  const m = new Map<string, T>();
  for (const t of d.tokens ?? []) if (t.status === "scored" && (!m.has(t.mint) || t.entry_time < m.get(t.mint)!.entry_time!)) m.set(t.mint, t);
  const toks = [...m.values()].sort((a, b) => (a.entry_time ?? 0) - (b.entry_time ?? 0));
  if (toks.length >= 3) wallets.push(toks);
}
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
function pearson(a: number[], b: number[]) {
  const ma = mean(a), mb = mean(b);
  let n = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); x += (a[i] - ma) ** 2; y += (b[i] - mb) ** 2; }
  return n / Math.sqrt(x * y);
}
const AXES: Record<string, (t: T) => boolean> = {
  sold: (t) => isDumped(t),
  bad: (t) => isBadForFollower(t),
  win: (t) => hadTwoXShot(t),
  quiet: (t) => isQuiet(t),
  rug: (t) => isRuggedForTrust(t),
};
console.log(`${wallets.length} wallets, ${wallets.reduce((a, w) => a + w.length, 0)} calls`);
for (const [k, f] of Object.entries(AXES)) {
  const all = wallets.flatMap((w) => w.map((t) => (f(t) ? 1 : 0)));
  const p = mean(all);
  const rates = wallets.map((w) => mean(w.map((t) => (f(t) ? 1 : 0))));
  const noise = mean(wallets.map((w) => (p * (1 - p)) / w.length));
  const tau = Math.sqrt(Math.max(0, mean(rates.map((r) => (r - p) ** 2)) - noise));
  const big = wallets.filter((w) => w.length >= 12);
  const r = pearson(big.map((w) => mean(w.filter((_, i) => i % 2).map((t) => (f(t) ? 1 : 0)))), big.map((w) => mean(w.filter((_, i) => !(i % 2)).map((t) => (f(t) ? 1 : 0)))));
  console.log(`${k.padEnd(6)} p ${p.toFixed(3)}  tau ${tau.toFixed(3)}  split-half SB ${((2 * r) / (1 + r)).toFixed(2)}  (${big.length} wallets ≥12)`);
}
