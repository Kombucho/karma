/**
 * Pre-call run-up: did the coin already run in the 10 minutes before the call? (path_1m[0] = price 10 min before
 * the call ÷ call price, engine/first-hour.ts.) Two questions:
 *   1. per call: what happened to followers, by how far the coin had run before the call;
 *   2. per caller: is "calls after a 2× run-up" a habit (base rate, tau, split-half), and does a caller's early
 *      rate predict their later sold-into and bad-call rates (held-out, same method as v5)?
 *
 *   npx tsx scripts/measure-runup.ts
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { isBadForFollower, isDumped } from "../src/lib/karma/engine/rules";

type T = Parameters<typeof isBadForFollower>[0] & { mint: string; status: string; entry_time?: number; path_1m?: Array<number | null>; dumped?: boolean };
const DIR = path.join(process.cwd(), "validation");
const RUN = 2;

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[xs.length >> 1];
function pearson(a: number[], b: number[]) {
  const ma = mean(a), mb = mean(b);
  let n = 0, x = 0, y = 0;
  for (let i = 0; i < a.length; i++) { n += (a[i] - ma) * (b[i] - mb); x += (a[i] - ma) ** 2; y += (b[i] - mb) ** 2; }
  return n / Math.sqrt(x * y);
}
const runOf = (t: T) => (t.path_1m?.[0] ? 1 / t.path_1m[0] : null);

const callers: T[][] = [];
const all: T[] = [];
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const d = JSON.parse(readFileSync(path.join(DIR, f), "utf8"));
  const m = new Map<string, T>();
  for (const t of d.tokens ?? []) if (t.status === "scored" && runOf(t) !== null && (!m.has(t.mint) || (t.entry_time ?? 0) < (m.get(t.mint)!.entry_time ?? 0))) m.set(t.mint, t);
  const toks = [...m.values()].sort((a, b) => (a.entry_time ?? 0) - (b.entry_time ?? 0));
  all.push(...toks);
  if (toks.length >= 8) callers.push(toks);
}

console.log(`${all.length} calls with a pre-call price, ${callers.length} callers with ≥8\n`);
const buckets: Array<[string, (r: number) => boolean]> = [
  [`ran ≥${RUN}× in the 10 min before`, (r) => r >= RUN],
  ["ran 1.3–2×", (r) => r >= 1.3 && r < RUN],
  ["flat (±30%)", (r) => r >= 0.77 && r < 1.3],
  ["fell before the call", (r) => r < 0.77],
];
for (const [name, f] of buckets) {
  const g = all.filter((t) => f(runOf(t)!));
  const rets = g.map((t) => t.copy_return_24h).filter((x): x is number => x != null);
  console.log(`${name.padEnd(30)} ${String(g.length).padStart(5)} (${((100 * g.length) / all.length).toFixed(0)}%)  median 24h ${(median(rets) * 100).toFixed(0)}%  bad ${(100 * mean(g.map((t) => (isBadForFollower(t) ? 1 : 0)))).toFixed(0)}%  sold into you ${(100 * mean(g.map((t) => (isDumped(t) ? 1 : 0)))).toFixed(0)}%`);
}

const ran = (t: T) => (runOf(t)! >= RUN ? 1 : 0);
const p = mean(all.map(ran));
const rates = callers.map((c) => mean(c.map(ran)));
const noise = mean(callers.map((c) => (p * (1 - p)) / c.length));
const tau = Math.sqrt(Math.max(0, mean(rates.map((r) => (r - p) ** 2)) - noise));
const big = callers.filter((c) => c.length >= 12);
const r = pearson(big.map((c) => mean(c.filter((_, i) => i % 2).map(ran))), big.map((c) => mean(c.filter((_, i) => !(i % 2)).map(ran))));
console.log(`\nper caller, "called after a ${RUN}× run-up": p ${p.toFixed(3)}  tau ${tau.toFixed(3)}  split-half ${((2 * r) / (1 + r)).toFixed(2)} (${big.length} callers ≥12)`);

const split = callers.map((c) => {
  const h = c.length >> 1;
  const early = c.slice(0, h), late = c.slice(h);
  return { rate: mean(early.map(ran)), sold: mean(late.map((t) => (isDumped(t) ? 1 : 0))), bad: mean(late.map((t) => (isBadForFollower(t) ? 1 : 0))), again: mean(late.map(ran)) };
}).sort((a, b) => a.rate - b.rate);
const k = Math.floor(split.length / 3);
const lo = split.slice(0, k), hi = split.slice(-k);
console.log(`held-out, low → high third: later run-up calls ${mean(lo.map((x) => x.again)).toFixed(3)} → ${mean(hi.map((x) => x.again)).toFixed(3)} · later sold into you ${mean(lo.map((x) => x.sold)).toFixed(3)} → ${mean(hi.map((x) => x.sold)).toFixed(3)} · later bad ${mean(lo.map((x) => x.bad)).toFixed(3)} → ${mean(hi.map((x) => x.bad)).toFixed(3)}`);
