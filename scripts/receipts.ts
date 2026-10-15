/**
 * The Receipts: does a Karma grade predict what a caller does next?
 *
 *   npm run receipts        # writes seed/receipts.json, read by /receipts
 *
 * Out of sample, per caller: their settled calls in time order, graded on the EARLIER half only (the same
 * trust model the site ships), then the LATER half checked against that grade. The later calls never touch
 * the grade, so a grade that "worked" here worked on calls it hadn't seen. One leak, stated on the page: the
 * market priors were fit on the whole corpus.
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { trustBreakdown, isCallerLoss, isRuggedForTrust, isRugged, isDumped, hadTwoXShot, isBadForFollower, isQuiet } from "../src/lib/karma/engine/rules";

const DIR = path.join(process.cwd(), "validation");
const OUT = path.join(process.cwd(), "seed", "receipts.json");
const MIN_CALLS = 8; // ≥4 to grade on, ≥4 to check
const PER_SIDE = 8;

interface Tok {
  mint: string;
  symbol: string | null;
  name: string | null;
  logo_url: string | null;
  status: string;
  label: string | null;
  entry_time: number | null;
  copy_peak_multiple: number | null;
  max_drop_from_peak_24h: number | null;
  wallet_realized_pnl_sol: number | null;
}

const BUCKETS = ["A+", "C", "D", "F"] as const;
type Bucket = (typeof BUCKETS)[number];
const bucketOf = (g: string): Bucket => (g === "S" || g === "A" || g === "B" ? "A+" : (g as Bucket));

const rows = Object.fromEntries(BUCKETS.map((b) => [b, { bucket: b, callers: 0, calls: 0, died: 0, unfair: 0, dumped: 0, two_x: 0, cost: 0 }]));
const bad: Array<Record<string, unknown>> = [];
const good: Array<Record<string, unknown>> = [];

for (const f of readdirSync(DIR)) {
  if (!f.endsWith(".json")) continue;
  const r = JSON.parse(readFileSync(path.join(DIR, f), "utf8"));
  const seen = new Set<string>();
  const toks: Tok[] = (r.tokens ?? [])
    .filter((t: Tok) => t.status === "scored" && !seen.has(t.mint) && seen.add(t.mint))
    .sort((a: Tok, b: Tok) => (a.entry_time ?? 0) - (b.entry_time ?? 0));
  if (toks.length < MIN_CALLS) continue;

  const half = Math.floor(toks.length / 2);
  const early = toks.slice(0, half);
  const late = toks.slice(half);
  const t = trustBreakdown({
    dumps: early.filter(isDumped).length,
    rugs: early.filter(isRuggedForTrust).length,
    twoX: early.filter(hadTwoXShot).length,
    losses: early.filter(isCallerLoss).length,
    bads: early.filter(isBadForFollower).length,
    quiet: early.filter(isQuiet).length,
    n: early.length,
  });
  const b = bucketOf(t.grade);
  const row = rows[b];
  row.callers++;
  row.calls += late.length;
  row.died += late.filter(isRugged).length;
  row.unfair += late.filter(isRuggedForTrust).length;
  row.dumped += late.filter(isDumped).length;
  row.two_x += late.filter(hadTwoXShot).length;
  row.cost += late.filter(isBadForFollower).length;

  const who = {
    wallet: r.wallet,
    handle: r.identity?.x_username ?? r.handle ?? null,
    avatar_url: r.identity?.avatar_url ?? null,
    grade: t.grade,
    karma: t.karma,
    graded_on: early.length,
    graded_until: early[early.length - 1].entry_time,
  };
  const receipt = (k: Tok) => ({
    ...who,
    mint: k.mint,
    symbol: k.symbol,
    logo_url: k.logo_url,
    called_at: k.entry_time,
    label: k.label,
    peak: k.copy_peak_multiple,
    drop: k.max_drop_from_peak_24h,
    caller_pnl_sol: k.wallet_realized_pnl_sol,
  });
  // One receipt per caller per side, the most recent that makes the point, so no single caller fills a column.
  const recent = [...late].reverse().filter((k) => k.symbol);
  if (b === "D" || b === "F") {
    const k = recent.find((x) => isDumped(x)) ?? recent.find((x) => isRuggedForTrust(x));
    if (k) bad.push(receipt(k));
  } else if (b === "A+") {
    const k = recent.find((x) => x.label === "WIN");
    if (k) good.push(receipt(k));
  }
}

const byTime = (a: Record<string, unknown>, b: Record<string, unknown>) => Number(b.called_at) - Number(a.called_at);
const out = {
  generated_at: new Date().toISOString(),
  callers: Object.values(rows).reduce((a, r) => a + r.callers, 0),
  calls: Object.values(rows).reduce((a, r) => a + r.calls, 0),
  rows: BUCKETS.map((b) => rows[b]),
  bad: bad.sort(byTime).slice(0, PER_SIDE),
  good: good.sort(byTime).slice(0, PER_SIDE),
};
writeFileSync(OUT, JSON.stringify(out, null, 2) + "\n");

const pc = (x: number, n: number) => `${Math.round((100 * x) / Math.max(n, 1))}%`;
console.log(`receipts: ${out.callers} callers, ${out.calls} later calls`);
for (const r of out.rows) console.log(`  ${r.bucket.padEnd(3)} ${String(r.callers).padStart(4)} callers  died ${pc(r.died, r.calls)}  dumped ${pc(r.dumped, r.calls)}  2× ${pc(r.two_x, r.calls)}  cost you ${pc(r.cost, r.calls)}`);
console.log(`  ${out.bad.length} bad receipts, ${out.good.length} good → ${OUT}`);
