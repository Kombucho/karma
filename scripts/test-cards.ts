/**
 * Card-model checks. No network. Locks the rules the v2 cards are not allowed to break:
 * neutral tiers, grouped caller tapes, platform deployers, and no invented "signals flagged" score.
 */
import { callerBasis, callerCard, callerTape, isPlatformDeployer, migratedLead, devCard, CALLER_TIER } from "../src/lib/karma/cards/model";
import { coinCard } from "../src/lib/karma/cards/coin-model";
import type { TokenReceipt, Trust } from "../src/lib/karma/data";
import type { CoinScan } from "../src/lib/karma/engine/coin";

let pass = 0;
const failures: string[] = [];
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { pass++; console.log(`  ✓ ${name}`); }
  else { failures.push(`${name}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`); console.log(`  ✗ ${name}`); }
}
function ok(name: string, cond: boolean, detail = "") {
  if (cond) { pass++; console.log(`  ✓ ${name}`); }
  else { failures.push(`${name} ${detail}`); console.log(`  ✗ ${name} ${detail}`); }
}

const trust = {
  karma: 68, grade: "S", title: "Chad", grade_floored: false, n: 4,
  dump_rate: 0, rug_rate: 0, dump_rate_observed: 0, rug_rate_observed: 0,
  dump_vs_market: 0.4, rug_vs_market: 0.4, karma_low: 45, karma_high: 91,
  evidence_weight: 0.5, confidence: "medium",
  opportunity: { two_x_rate: 0.5, vs_market: 2, reliability: 0.2 },
  verdict: "0 dumps, 0 rugs in 4 calls. Cleaner than the trenches on both counts.",
  model: "t", priors_version: "t", as_of: 0,
} satisfies Trust;

const tok = (over: Partial<TokenReceipt>): TokenReceipt => ({
  mint: Math.random().toString(36).slice(2),
  symbol: null, name: null, status: "scored", label: "NEUTRAL",
  entry_time: 1, entry_price: null, copy_return_24h: null, copy_peak_multiple: null, max_drop_from_peak_24h: null,
  ...over,
});

console.log("\ncaller tape");
const tokens = [
  tok({ label: "WIN", mint: "w" }),
  tok({ dumped: true, label: "WIN", mint: "d" }),
  tok({ rugged: true, label: "LOSS", mint: "r" }),
  tok({ label: "NEUTRAL", mint: "f" }),
];
check("grouped dump, rug, win, flat — not input order", callerTape(tokens), ["dump", "rug", "win", "flat"]);

const view = callerCard({ handle: "CryptoCurb", wallet: "5hh7UE6i2BtyCvaMMadS71wFwK88JRmtRTfXkjZ3CHvF", trust, tokens });
check("S tier is neutral", view.tier, "TOP TIER");
check("cleaner phrase", view.phrase, "CLEANER THAN TRENCH");
ok("no CURSED tier", !Object.values(CALLER_TIER).some((t) => /cursed/i.test(t)));
ok("caller card has no jev", !JSON.stringify(view).toLowerCase().includes("jev"));
check("dump bar matches observed count", view.bars[0].countLabel, "0 of 4");
check("2x bar is shown not scored", view.bars[2].note?.includes("shown, not scored"), true);
check("default basis stays calls", view.sub.includes("graded calls"), true);
const fomo = callerCard({ handle: null, wallet: "Fomo111111111111111111111111111111111111", trust, tokens, basis: "fomo" });
check("undoxxed fomo wallet keeps the fomo name", fomo.name, "Fomo wallet");
ok("fomo card names the record", fomo.sub.includes("Fomo calls") && fomo.tapeTitle.includes("FOMO CALLS"));
check("fomo basis", callerBasis({ kind: "apes", venue: "fomo" }), "fomo");
check("ape basis", callerBasis({ kind: "apes" }), "apes");
check("callout basis", callerBasis({ kind: "callouts" }), "calls");

console.log("\ndev");
check("70/69 is a platform", isPlatformDeployer(70, 69), true);
check("10/70 is not", isPlatformDeployer(70, 10), false);
check("19/19 is too small to call a platform", isPlatformDeployer(19, 19), false);
check("migrated lead", migratedLead(10, 70), "10 of 70 migrated");
check("capped lead", migratedLead(10, 70, true), "10 of 70+ migrated");

const platform = devCard({
  wallet: "Platform1111111111111111111111111111111111",
  launches: 70, capped: false, graduated: 69, alive: 40, holdsPct: 0, ageLabel: "aged wallet",
  trust: null, history: [], historyNote: "none stored",
});
check("platform tier", platform.tier, "PLATFORM");
ok("platform does not celebrate a personal grade", platform.quote.includes("platform"));
ok("platform hero leads with migrated", platform.hero.startsWith("69 of 70"));

const dev = devCard({
  wallet: "Dev111111111111111111111111111111111111111",
  launches: 70, capped: false, graduated: 10, alive: 2, holdsPct: 0, ageLabel: null,
  trust: null,
  history: [
    { mint: "a", symbol: "A", pct_bundled: 12.4 },
    { mint: "b", symbol: "B", pct_bundled: null },
  ],
  historyNote: "partial",
});
check("bundle percent is shown", dev.cells[0].label, "12%");
check("missing scan is a blank, not zero", dev.cells[1].label, "—");
check("missing scan tone", dev.cells[1].tone, "unknown");
ok("dev card has no jev", !JSON.stringify(dev).toLowerCase().includes("jev"));

console.log("\ncoin");
const scan = {
  mint: "mint", chain: "solana", symbol: "LMAO", name: "LMAO!", logo_url: null, checked_at: 0,
  eligible: true, refusal_reasons: [], provisional: false, age_seconds: 3600 * 24 * 360, volume_24h_usd: 0,
  holders: [
    { wallet: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", pct_supply: 8, kind: "wallet", handle: null, verified: false, source_url: null, grade: null, title: null, wallet_age_days: 10, funder: "funder", funded_sol: 1, bundle_id: 1 },
    { wallet: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", pct_supply: 2, kind: "kol", handle: "bob", verified: true, source_url: null, grade: "A", title: "Solid", wallet_age_days: 100, funder: null, funded_sol: null, bundle_id: null },
  ],
  bundles: [], creator: null, creator_fanout: null, dev: null, market: null, evm_holder_book: null, chart_ref: null,
  holder_sample: null, token_safety: { severity: "clean", risks: [], program: "spl" }, holder_clusters: [],
  summary: {
    top_n: 2, pct_kol: 2, pct_bad_kol: 0, pct_fresh: 0, pct_bundled: 8, pct_unknown: 0, pct_infra_excluded: 0,
    top1_pct: 8, top5_pct: 10, top10_pct: 10, holder_count: 100,
    signals: ["sybil"], verdict: "sybil.", readout: ["Manufactured or coordinated: one bundle."],
  },
} as unknown as CoinScan;

const coin = coinCard(scan)!;
ok("coin hero is the verdict, not a signal count", coin.hero === "COORDINATED" || coin.hero === "CAUTION" || coin.hero === "DANGER" || coin.hero === "NO RED FLAGS");
ok("no signals-flagged score", !JSON.stringify(coin).toLowerCase().includes("signals flagged"));
check("biggest holder first is the bundle", coin.cells[0].tone, "connected");
check("known caller second", coin.cells[1].tone, "caller");

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.log(failures.join("\n"));
  process.exit(1);
}
