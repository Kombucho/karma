/**
 * How do wallets graded on their own buys (apes, Fomo) actually trade? A Fomo buy goes out to copiers, and so does
 * the sell: the fair question is what copying them in AND out did to your money, not what a 24h hold did.
 *
 * Per coin, from the wallet's own pump.fun trades (USD in and out):
 *   copy return  (USD out + what's still held, marked at the call's 24h price) ÷ USD in
 *   cut          a losing coin they sold out of (≥90% of the bag) before it fell past half
 *   rode         a coin still mostly held while marked at under half the entry
 * Per wallet: copy win rate, median copy return, how often losers were cut, and split-half reliability
 * (odd vs even coins) to see whether each is a trait of the trader or luck of the coins.
 *
 *   npx tsx scripts/measure-traders.ts      # trades cached in .cache/trades
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fetchWalletTrades } from "../src/lib/karma/callouts";
import type { WalletTrade as PumpTrade } from "../src/lib/karma/engine/exit";
import { db } from "../src/lib/karma/db";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

type Tok = { mint: string; status: string; entry_time: number | null; entry_price: number | null; market_price_at_entry: number | null; price_24h: number | null; caller_exit?: { act: string } };
type Coin = { copy: number; win: boolean; lost: boolean; cut: boolean; rode: boolean; sold_into: boolean; hold_s: number | null };

const DIR = path.join(process.cwd(), ".cache", "trades");
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
const pearson = (x: number[], y: number[]) => {
  const n = x.length, mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxy / Math.sqrt(sxx * syy);
};

async function trades(wallet: string, since: number): Promise<PumpTrade[] | null> {
  const f = path.join(DIR, `${wallet}.json`);
  if (existsSync(f)) return JSON.parse(readFileSync(f, "utf8"));
  const t = await fetchWalletTrades(wallet, since).catch(() => null);
  if (t) writeFileSync(f, JSON.stringify(t));
  return t;
}

function coinOf(tok: Tok, tr: PumpTrade[]): Coin | null {
  const at = (t: PumpTrade) => new Date(t.timestamp).getTime() / 1000;
  const buys = tr.filter((t) => t.isBuy), sells = tr.filter((t) => !t.isBuy);
  const bought = buys.reduce((a, t) => a + Number(t.baseAmount ?? 0), 0);
  const cost = buys.reduce((a, t) => a + Number(t.amountUsd ?? 0), 0);
  if (bought <= 0 || cost <= 0) return null;
  const sold = Math.min(bought, sells.reduce((a, t) => a + Number(t.baseAmount ?? 0), 0));
  const out = sells.reduce((a, t) => a + Number(t.amountUsd ?? 0), 0);
  const entry = tok.market_price_at_entry ?? tok.entry_price;
  const mark = entry && tok.price_24h != null ? tok.price_24h / entry : null;
  const held = (bought - sold) / bought;
  if (held > 0.1 && mark == null) return null; // can't value what's still held
  const copy = (out + held * cost * (mark ?? 0)) / cost;
  const exited = held <= 0.1;
  const lastSell = sells.length ? Math.max(...sells.map(at)) : null;
  const firstBuy = Math.min(...buys.map(at));
  return {
    copy, win: copy > 1, lost: copy < 1,
    cut: exited && copy < 1 && copy >= 0.5,
    rode: !exited && (mark ?? 1) < 0.5,
    sold_into: tok.caller_exit?.act === "sold_into",
    hold_s: exited && lastSell ? lastSell - firstBuy : null,
  };
}

async function main() {
  mkdirSync(DIR, { recursive: true });
  const c = db();
  if (!c) throw new Error("no store");
  const reps: Array<{ wallet: string; venue: string | null; tokens: Tok[] }> = [];
  for (let from = 0; ; from += 200) {
    const { data, error } = await c.from("wallet_facts").select("v").like("key", "callrep:%").eq("v->>kind", "apes").range(from, from + 199);
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as Array<{ v: { wallet: string; venue?: string; tokens?: Tok[] } }>) reps.push({ wallet: r.v.wallet, venue: r.v.venue ?? null, tokens: r.v.tokens ?? [] });
    if (!data || data.length < 200) break;
  }
  console.log(`${reps.length} ape wallets (${reps.filter((r) => r.venue === "fomo").length} Fomo)`);

  const rows: Array<{ wallet: string; fomo: boolean; coins: Coin[] }> = [];
  for (const [i, r] of reps.entries()) {
    const toks = r.tokens.filter((t) => t.status === "scored" && t.entry_time);
    if (!toks.length) continue;
    const since = Math.min(...toks.map((t) => t.entry_time!)) - 86400;
    const tr = await trades(r.wallet, since);
    if (!tr) continue;
    const by = new Map<string, PumpTrade[]>();
    for (const t of tr) by.set(t.mint, [...(by.get(t.mint) ?? []), t]);
    const coins = toks.map((t) => coinOf(t, by.get(t.mint) ?? [])).filter((x): x is Coin => !!x);
    rows.push({ wallet: r.wallet, fomo: r.venue === "fomo", coins });
    if (i % 25 === 0) console.log(`  ${i + 1}/${reps.length}`);
  }

  const all = rows.flatMap((r) => r.coins);
  const report = (label: string, cs: Coin[]) => {
    const losers = cs.filter((x) => x.lost);
    console.log(`${label}: ${cs.length} coins · copy win ${(100 * cs.filter((x) => x.win).length / cs.length).toFixed(0)}% · median copy ${median(cs.map((x) => x.copy)).toFixed(2)}× · losers cut ${(100 * losers.filter((x) => x.cut).length / losers.length).toFixed(0)}% · rode to under half ${(100 * cs.filter((x) => x.rode).length / cs.length).toFixed(0)}% · sold into ${(100 * cs.filter((x) => x.sold_into).length / cs.length).toFixed(0)}% · median hold ${(median(cs.map((x) => x.hold_s).filter((x): x is number => x != null)) / 60).toFixed(0)} min`);
  };
  report("all", all);
  report("fomo", rows.filter((r) => r.fomo).flatMap((r) => r.coins));
  report("other", rows.filter((r) => !r.fomo).flatMap((r) => r.coins));

  // Trait or luck: odd coins vs even coins, wallets with 10+ coins.
  const big = rows.filter((r) => r.coins.length >= 10);
  const half = (cs: Coin[], k: number) => cs.filter((_, i) => i % 2 === k);
  const rate = (cs: Coin[], f: (x: Coin) => boolean) => cs.filter(f).length / Math.max(cs.length, 1);
  for (const [name, f] of [["copy win", (x: Coin) => x.win], ["rode", (x: Coin) => x.rode], ["sold into", (x: Coin) => x.sold_into], ["cut (of all)", (x: Coin) => x.cut]] as const) {
    console.log(`split-half ${name}: r = ${pearson(big.map((r) => rate(half(r.coins, 0), f)), big.map((r) => rate(half(r.coins, 1), f))).toFixed(2)} (${big.length} wallets)`);
  }
  console.log(`split-half median copy: r = ${pearson(big.map((r) => Math.log(median(half(r.coins, 0).map((x) => x.copy)) + 0.01)), big.map((r) => Math.log(median(half(r.coins, 1).map((x) => x.copy)) + 0.01))).toFixed(2)}`);
  writeFileSync(path.join(process.cwd(), ".cache", "traders.json"), JSON.stringify(rows));
}

main().catch((e) => { console.error(e); process.exit(1); });
