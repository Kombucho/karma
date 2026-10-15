/**
 * Time every stored call's caller exit against the call (src/lib/karma/engine/exit.ts) and re-label it:
 * DUMP only when the caller sold into the call's buyers or got out before followers ever had a window,
 * RUG-they-rode when they lost with you. Then re-apply the trust model.
 *
 *   npm run exit-timing                 # fetch any missing trades (cached under .cache/trades), print the shift
 *   npm run exit-timing -- --write      # also rewrite validation/*.json
 *   npm run exit-timing -- --offline    # cached trades only, no network (seconds)
 *
 * The trade fetch is pump.fun user-trades at the shared ~1.2s pace: a full pass over the corpus is about an hour,
 * resumable (each wallet's trades are cached once).
 */

import { mkdirSync, readFileSync, readdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { applyTrust, fetchWalletTrades, relabelFromTrades, tradesByMint, type Scored } from "../src/lib/karma/callouts";
import type { WalletTrade } from "../src/lib/karma/engine/exit";

const DIR = path.join(process.cwd(), "validation");
const CACHE = path.join(process.cwd(), ".cache", "trades");
const DAY = 86400;
const write = process.argv.includes("--write");
const offline = process.argv.includes("--offline");
mkdirSync(CACHE, { recursive: true });

async function tradesOf(wallet: string, since: number): Promise<WalletTrade[] | null> {
  const f = path.join(CACHE, `${wallet}.json`);
  if (existsSync(f)) return JSON.parse(readFileSync(f, "utf8"));
  if (offline) return null;
  const t = await fetchWalletTrades(wallet, since, 15).catch(() => null);
  if (t) writeFileSync(f, JSON.stringify(t.map(({ isBuy, timestamp, mint, baseAmount, amountUsd }) => ({ isBuy, timestamp, mint, baseAmount, amountUsd }))));
  return t;
}

async function main() {
  const files = readdirSync(DIR).filter((f) => f.endsWith(".json"));
  const shift = new Map<string, number>();
  const acts = new Map<string, number>();
  let timed = 0;
  let calls = 0;
  let wallets = 0;
  const grades = new Map<string, number>();
  for (const [i, f] of files.entries()) {
    const full = path.join(DIR, f);
    const d = JSON.parse(readFileSync(full, "utf8"));
    const toks: Scored[] = (d.tokens ?? []).filter((t: Scored) => t.status === "scored" && t.price_source === "geckoterminal" && t.entry_time);
    if (!toks.length) continue;
    const earliest = Math.min(...toks.map((t) => t.entry_time!));
    const trades = await tradesOf(d.wallet, earliest - DAY);
    if (!trades) continue;
    wallets++;
    const reach = trades.length ? Math.min(...trades.map((t) => new Date(t.timestamp).getTime() / 1000)) : Infinity;
    const byMint = tradesByMint(trades);
    for (const t of toks) {
      calls++;
      if (t.entry_time! - 3600 < reach) continue; // older than the trades we reached: keep the label
      const before = t.label ?? "–";
      if (!relabelFromTrades(t, byMint.get(t.mint) ?? [])) continue;
      timed++;
      acts.set(t.caller_exit!.act, (acts.get(t.caller_exit!.act) ?? 0) + 1);
      const k = `${before} → ${t.label}`;
      shift.set(k, (shift.get(k) ?? 0) + 1);
    }
    const g0 = d.trust?.grade ?? "–";
    applyTrust(d);
    const g1 = d.trust?.grade ?? "–";
    if (g0 !== g1) grades.set(`${g0} → ${g1}`, (grades.get(`${g0} → ${g1}`) ?? 0) + 1);
    d.scan = { ...(d.scan ?? {}), exit_timed: d.tokens.filter((t: Scored) => t.caller_exit).length };
    if (write) writeFileSync(full, JSON.stringify(d, null, 2));
    if (!offline && i % 25 === 0) console.log(`  ${i + 1}/${files.length} wallets`);
  }
  const sorted = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).map(([k, v]) => `    ${k.padEnd(22)} ${v}`).join("\n");
  console.log(`\n${wallets} wallets, ${calls} settled calls, ${timed} timed (${Math.round((100 * timed) / Math.max(calls, 1))}%)`);
  console.log(`  what the caller did:\n${sorted(acts)}`);
  console.log(`  label shift:\n${sorted(shift)}`);
  console.log(`  grade shift:\n${sorted(grades)}`);
  console.log(write ? "\n✓ written" : "\n(dry run: --write to apply)");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
