/**
 * Twin wallets → seed/twins.json. Two wallets that, call after call from many different callers, buy in the same second
 * at a steady size ratio (most often equal) and sell in the same second: one operator's wallets, or one bot's.
 *
 * Source: Dexter's pre-call tapes (every wallet that bought before a caller's call, with SOL in, seconds before, and the
 * first sell after). Found by the 2026-10-21 dreamer session and held out of sample: 12 pairs on the waking half against
 * a null of 0, also under a null that keeps the bot bursts. They don't predict how a call ends (the losing-call link was
 * bot-heavy tapes), so the site only uses them to count a pair as one buyer, never in a grade.
 *
 * Bar (kept from the held-out test, plus the same-sell guard the review asked for): each wallet in 8+ calls, together in
 * 8+ calls from 5+ callers, entry within 1 s in 70%+ of them, one size ratio (±3%) in 70%+, and 3+ identical sell seconds.
 *
 *   npx tsx scripts/twins.ts [tapes.jsonl]   (default: ~/Desktop/03_Code/Dexter/data/quant/precall-wide/reads.jsonl)
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

type Pre = [string, number, number, number, number, number, number]; // wallet, sol in, s before call, sold before, sold 15m after, s to first sell (-1 none), bought again
interface Read { caller: string; handle: string; mint: string; at: number; ok: boolean; pre: Pre[] }

const SRC = process.argv[2] ?? path.join(process.env.HOME ?? "", "Desktop", "03_Code", "Dexter", "data", "quant", "precall-wide", "reads.jsonl");
const BAR = { min_sol: 0.04, wallet_calls: 8, together: 8, callers: 5, entry_s: 1, entry_share: 0.7, ratio_tol: 0.03, ratio_share: 0.7, same_sell: 3 };

const reads = readFileSync(SRC, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Read);
const seen = new Set<string>();
const calls = reads
  .filter((r) => r.ok && r.pre?.length)
  .sort((a, b) => a.at - b.at)
  .filter((r) => (seen.has(`${r.mint}:${r.caller}`) ? false : (seen.add(`${r.mint}:${r.caller}`), true)))
  .map((r) => ({ ...r, pre: r.pre.filter((p) => p[1] >= BAR.min_sol) }));

const inCalls = new Map<string, number>();
for (const c of calls) for (const w of new Set(c.pre.map((p) => p[0]))) inCalls.set(w, (inCalls.get(w) ?? 0) + 1);

type Meet = { a: Pre; b: Pre; handle: string; at: number };
const meets = new Map<string, Meet[]>();
for (const c of calls) {
  const rows = c.pre.filter((p) => (inCalls.get(p[0]) ?? 0) >= BAR.wallet_calls);
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++) {
      if (rows[i][0] === rows[j][0]) continue;
      const [a, b] = rows[i][0] < rows[j][0] ? [rows[i], rows[j]] : [rows[j], rows[i]];
      const k = `${a[0]}|${b[0]}`;
      (meets.get(k) ?? meets.set(k, []).get(k)!).push({ a, b, handle: c.handle, at: c.at });
    }
}

const pairs = [];
for (const [k, m] of meets) {
  if (m.length < BAR.together) continue;
  const callers = new Set(m.map((x) => x.handle)).size;
  if (callers < BAR.callers) continue;
  const entry = m.filter((x) => Math.abs(x.a[2] - x.b[2]) <= BAR.entry_s).length / m.length;
  if (entry < BAR.entry_share) continue;
  // One size ratio (smaller over bigger) that most meetings share, within 3% of it.
  const r = m.map((x) => Math.min(x.a[1], x.b[1]) / Math.max(x.a[1], x.b[1]));
  let best = 0, ratio = 0;
  for (const c of r) {
    const n = r.filter((v) => Math.abs(v - c) <= BAR.ratio_tol * c).length;
    if (n > best) { best = n; ratio = c; }
  }
  if (best / m.length < BAR.ratio_share) continue;
  const bothSold = m.filter((x) => x.a[5] !== -1 && x.b[5] !== -1);
  const sameSell = bothSold.filter((x) => x.a[5] === x.b[5]).length;
  if (sameSell < BAR.same_sell) continue;
  const [a, b] = k.split("|");
  pairs.push({
    a, b, together: m.length, callers, ratio: +ratio.toFixed(3), entry_same: +entry.toFixed(2), both_sold: bothSold.length, same_sell: sameSell,
    first: new Date(Math.min(...m.map((x) => x.at)) * 1000).toISOString().slice(0, 10), last: new Date(Math.max(...m.map((x) => x.at)) * 1000).toISOString().slice(0, 10),
  });
}
pairs.sort((x, y) => y.together - x.together);

const out = { generated_at: new Date().toISOString(), source: { calls: calls.length, file: path.basename(SRC) }, bar: BAR, pairs };
writeFileSync(path.join(process.cwd(), "seed", "twins.json"), JSON.stringify(out, null, 1) + "\n");
console.log(`${calls.length} calls → ${pairs.length} twin pairs`);
for (const p of pairs) console.log(`  ${p.a.slice(0, 6)} ${p.b.slice(0, 6)}  ${p.together} calls, ${p.callers} callers, ratio ${p.ratio}, same entry ${p.entry_same}, same sell ${p.same_sell}/${p.both_sold}`);
