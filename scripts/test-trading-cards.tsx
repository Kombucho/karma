/**
 * Render tests for the trading cards: each card paints, banned words stay out,
 * and every data-explain id has an entry in the copy file.
 */
import { renderToStaticMarkup } from "react-dom/server";
import TradingCard from "../src/components/trading-card/TradingCard";
import { EXPLAIN } from "../src/lib/karma/cards/trading/explain";
import { tradingCoinFromScan } from "../src/lib/karma/cards/trading/coin";
import { tradingCompactFromIntel } from "../src/lib/karma/cards/trading/compact";
import { tradingDevFromInput } from "../src/lib/karma/cards/trading/dev";
import { tradingWalletFromBehavior, tradingWalletFromReport, tradingWalletLoading } from "../src/lib/karma/cards/trading/wallet";
import type { CoinScan } from "../src/lib/karma/engine/coin";
import type { WalletReport } from "../src/lib/karma/data";
import type { BehaviorRead } from "../src/lib/karma/engine/fingerprint";

let pass = 0;
const failures: string[] = [];
function ok(name: string, cond: boolean, detail = "") {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(`${name} ${detail}`);
    console.log(`  ✗ ${name} ${detail}`);
  }
}

const ATTRIBUTED = /\b(?:GMGN|KOLScan) labels(?: as|:) [^.;]*/gi;
const BANNED = /\b(crews?|bundled|bundlers?|cabals?|scams?|ruggers?|recycled|manufactured|sybils?)\b/gi;
const COIN_WORD = /\b(clean|safe)\b/gi;
function hits(s: string): string[] {
  const v = s.replace(ATTRIBUTED, " ").replace(/\btoken safety\b/gi, "token check");
  return [...(v.match(BANNED) ?? []), ...(v.match(COIN_WORD) ?? [])];
}

const scan = {
  mint: "Mint111111111111111111111111111111111111111",
  chain: "solana",
  symbol: "PEBBLO",
  name: "Pebblo",
  checked_at: 1_700_000_000,
  eligible: true,
  partial: false,
  holders: [
    { wallet: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", pct_supply: 8, kind: "wallet", handle: "@hidden", bundle_id: 1 },
    { wallet: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", pct_supply: 3, kind: "wallet", handle: null, bundle_id: null },
  ],
  holder_clusters: [],
  holder_entry: null,
  token_safety: { program: "spl", severity: "clean", risks: [], checked: true },
  gmgn: null,
  market: { mcap_usd: 84200 },
  summary: {
    top_n: 2, pct_kol: 0, pct_bad_kol: 0, pct_fresh: 3, pct_bundled: 8, pct_unknown: 80,
    pct_infra_excluded: 0, top1_pct: 8, top5_pct: 11, top10_pct: 31, holder_count: 40, signals: [], verdict: "", readout: [],
  },
  dev: null, creator: null, creator_fanout: null, holder_sample: null, bundles: [],
} as unknown as CoinScan;

const coin = tradingCoinFromScan(scan);
const partial = tradingCoinFromScan({ ...scan, partial: true, summary: null, holders: [] } as CoinScan);
const unchecked = tradingCoinFromScan({
  ...scan,
  token_safety: { program: "other", severity: "unknown", risks: [], checked: false, unchecked_reason: "RPC timed out" },
} as unknown as CoinScan);

const report = {
  wallet: "Fh3q111111111111111111111111111111111111",
  computed_at: 1_700_000_000,
  trust: { grade: "B", verdict: "Followers did about as well as with a typical caller.", win_rate: 0.42, n: 12 },
  score: { n_tokens: 12, wallet_realized_pnl_sol: 4.2 },
  tokens: [],
} as unknown as WalletReport;
const wallet = tradingWalletFromReport(report, 2)!;
const behavior = tradingWalletFromBehavior({
  wallet: report.wallet,
  klass: "bot/scalper",
  n_trades: 40,
  window_hours: 20,
  trades_per_day: 48,
  distinct_mints: 9,
  sell_ratio: 0.5,
  median_hold_min: 7,
  round_trips: 10,
  one_shot_share: null,
  one_shot_median_usd: null,
  sniped: 1,
  sniper_sampled: 4,
  verdict: "Buys often and is usually out within minutes.",
  complete: true,
  checked_at: 1_700_000_000,
} as BehaviorRead, 0, 1_700_000_000);

const dev = tradingDevFromInput({
  wallet: "Dev111111111111111111111111111111111111111",
  computedAt: 1_700_000_000,
  launches: 10,
  capped: false,
  read: 10,
  settled: 8,
  drew: 3,
  dumps: 1,
  bought: 3,
  grade: "C",
  verdict: "3 of 8 settled launches drew buyers.",
  standing: null,
  dumpVsMarket: 0.9,
  alive: 2,
  recent: [
    { symbol: "AAA", ath_usd: 20000, created: 1_699_000_000, drew_buyers: true, settled: true },
    { symbol: "BBB", ath_usd: 1000, created: 1_699_100_000, drew_buyers: false, settled: true },
  ],
});
const devLoading = tradingDevFromInput({
  wallet: dev.name ? "Dev111111111111111111111111111111111111111" : "Dev111111111111111111111111111111111111111",
  computedAt: null,
  launches: 4,
  capped: false,
  read: null,
  settled: null,
  drew: null,
  dumps: null,
  bought: null,
  grade: null,
  verdict: null,
  standing: null,
  dumpVsMarket: null,
  alive: null,
  recent: [],
  loading: true,
});

const compact = tradingCompactFromIntel({ mint: scan.mint, symbol: "PEBBLO", level: "danger", onRecord: 3, nowMs: 1_700_000_000_000 });
const partialCard = tradingCompactFromIntel({
  mint: scan.mint,
  symbol: "PEBBLO",
  level: "partial",
  onRecord: 0,
  nowMs: 1_700_000_000_000,
  deeper: ["launch"],
  failures: [{ input: "holders", reason: "the read didn't come back" }],
});

function paint(model: Parameters<typeof TradingCard>[0]["model"]) {
  return renderToStaticMarkup(<TradingCard model={model} theme="light" />);
}

console.log("\ntrading card render");
const html = {
  coin: paint(coin),
  partial: paint(partial),
  unchecked: paint(unchecked),
  wallet: paint(wallet),
  behavior: paint(behavior),
  loading: paint(tradingWalletLoading(report.wallet)),
  dev: paint(dev),
  devLoading: paint(devLoading),
  compact: paint(compact),
  states: paint(partialCard),
};

ok("coin card renders the ticker", html.coin.includes("$PEBBLO"));
ok("coin card renders the three stats", html.coin.includes("Top 10") && html.coin.includes("Related wallets") && html.coin.includes("Insider-shaped"));
ok("coin card renders pump security", html.coin.includes("PUMP SECURITY"));
ok("coin card has a verdict word", /DANGER|CAREFUL|COORDINATED|NO RED FLAGS|PARTLY READ/.test(html.coin));
ok("partial scan says PARTLY READ", html.partial.includes("PARTLY READ"));
ok("failed token check says not checked", html.unchecked.includes("not checked"));
ok("wallet card renders the letter and win rate", html.wallet.includes("Win rate") && html.wallet.includes("PNL 30D"));
ok("wallet 30-day pnl is not invented", html.wallet.includes("not checked"));
ok("behaviour card renders hold", html.behavior.includes("7m") || html.behavior.includes("Avg hold"));
ok("wallet loading state is a state line", html.loading.includes("READING") && html.loading.includes("not checked"));
ok("dev card renders the grade and drew buyers", html.dev.includes(">C<") && html.dev.includes("DREW BUYERS"));
ok("dev loading does not pretend a letter", html.devLoading.includes("not checked") || html.devLoading.includes("—"));
ok("compact card renders the verdict", html.compact.includes("DANGER") && html.compact.includes("3"));
ok("partly read is on the card", html.states.includes("PARTLY READ"));
ok("deeper scan is on the card", html.states.includes("deeper scan going on: launch"));
ok("couldn't read is on the card", html.states.includes("couldn") && html.states.includes("holders"));
ok("a missing number says not checked", html.states.includes("not checked"));
ok("organic tag stays off", !Object.values(html).some((h) => /organic/i.test(h)));
ok("no handles on the cards", !Object.values(html).some((h) => /@\w+/.test(h)));
ok("popovers are not in the static card", !Object.values(html).some((h) => h.includes("kt-pop")));

const ids = new Set<string>();
for (const h of Object.values(html)) {
  for (const m of h.matchAll(/data-explain="([^"]+)"/g)) ids.add(m[1]);
}
const missing = [...ids].filter((id) => !(id in EXPLAIN));
ok("every data element has an explanation", missing.length === 0, missing.join(", "));
const explainHits = Object.values(EXPLAIN).flatMap((e) => hits([e.title, e.means, e.how, e.source, e.caveats].join(" ")).map((w) => `${w} in ${e.title}`));
ok("explanation copy has no banned words", explainHits.length === 0, explainHits.slice(0, 6).join(" | "));
const jargon = Object.entries(EXPLAIN).flatMap(([id, e]) => {
  const text = [e.means, e.how, e.source, e.caveats].join(" ");
  const words = text.split(/\s+/).filter(Boolean).length;
  const bad = [];
  if (words < 40 || words > 60) bad.push(`${words} words`);
  if (/\b(solanaVerdict|evmVerdict|entryCohort|\.ts\b|CoinScan)\b/.test(text)) bad.push("jargon");
  return bad.length ? [`${id}: ${bad.join(", ")}`] : [];
});
ok("explanations stay plain and short", jargon.length === 0, jargon.slice(0, 6).join(" | "));
const cardHits = Object.values(html).flatMap((h) => hits(h).map((w) => w));
ok("rendered cards have no banned words", cardHits.length === 0, cardHits.slice(0, 8).join(", "));

const required = ["coin.verdict", "coin.coordinated", "coin.stat.top10", "coin.grid.related", "coin.security", "wallet.pnl", "wallet.stat.win", "dev.grade", "dev.art", "dev.threshold", "compact.verdict", "compact.deeper", "compact.couldnt", "coin.organic"];
const coordinated = [EXPLAIN["coin.coordinated"].means, EXPLAIN["coin.coordinated"].how, EXPLAIN["coin.coordinated"].source, EXPLAIN["coin.coordinated"].caveats].join(" ");
ok("COORDINATED describes related wallets", /related|together/.test(coordinated) && coordinated.includes("COORDINATED"));
ok("COORDINATED stays neutral", !/\b(clean|safe|manufactured|sybils?|crews?|bundled)\b/i.test(coordinated));
ok("organic slot exists in the copy file", "coin.organic" in EXPLAIN);
ok("required explanations are in the catalog", required.every((id) => id in EXPLAIN));

console.log("\nresult");
if (failures.length) {
  console.log(`\n${failures.length} failed, ${pass} passed`);
  process.exit(1);
}
console.log(`\n${pass} passed`);
