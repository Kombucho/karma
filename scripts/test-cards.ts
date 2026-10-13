/**
 * Card-model checks. No network. Locks the rules the v2 cards are not allowed to break:
 * neutral tiers, grouped caller tapes, platform deployers, and no invented "signals flagged" score.
 */
import { callerBasis, callerCard, callerTape, isPlatformDeployer, migratedLead, devCard, CALLER_TIER, DEV_TIERS } from "../src/lib/karma/cards/model";
import { coinCard, COIN_TIER } from "../src/lib/karma/cards/coin-model";
import { heroLines, displayLines, phraseLines, squareGlyphPx, monoFontSize, barGeometry } from "../src/lib/karma/cards/layout";
import { labelInk, CARD, TONE_FILL } from "../src/lib/karma/cards/palette";
import { cardSvg, SVG_BODY_X, SVG_TRACK_W } from "../src/lib/karma/cards/svg";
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
check("platform hero is the count", platform.hero, "69 of 70");
check("platform phrase carries migrated", platform.phrase, "MIGRATED");
ok("migrate tick names the marker", platform.bars[0].tickLabel.startsWith("white tick = "));
ok("migrate tick does not swallow the note", platform.bars[0].note === "shown, not scored");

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

const noList = devCard({
  wallet: "NoList111111111111111111111111111111111111",
  launches: null, capped: false, graduated: null, alive: null, holdsPct: null, ageLabel: null,
  history: [], historyNote: "Pump.fun didn't return a launch list, so there is no bundle history to show.",
});
check("no launch list is not a shipping grade", noList.tier, "NO LAUNCH LIST");
check("no launch list phrase is not a second badge", noList.phrase, "NOTHING TO GRADE");
ok("no launch list does not say mixed shipper", noList.tier !== "MIXED SHIPPER");
const tiny = devCard({
  wallet: "Tiny1111111111111111111111111111111111111",
  launches: 350, capped: true, graduated: 1, alive: null, holdsPct: null, ageLabel: null,
  history: [], historyNote: "none stored",
});
check("a rate under half a percent is not zero", tiny.score, "<1% of launches");
check("capped hero keeps the plus", tiny.hero, "1 of 350+");
const oneLaunch = devCard({
  wallet: "One11111111111111111111111111111111111111",
  launches: 1, capped: false, graduated: 1, alive: 1, holdsPct: 0, ageLabel: "6d old",
  history: [], historyNote: "No recent launches on the list.",
});
check("one launch is a first launch", oneLaunch.tier, "FIRST LAUNCH");
ok("one launch is singular", oneLaunch.quote.includes("1 coin,"));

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
  holder_entry: { cohort_pct: 7.8, entries: [], routers: [] },
  summary: {
    top_n: 2, pct_kol: 2, pct_bad_kol: 0, pct_fresh: 0, pct_bundled: 8, pct_unknown: 0, pct_infra_excluded: 0,
    top1_pct: 8, top5_pct: 10, top10_pct: 9, holder_count: 20,
    signals: ["sybil"], verdict: "sybil.", readout: ["Manufactured or coordinated: one bundle."],
  },
} as unknown as CoinScan;

const coin = coinCard(scan)!;
check("coin hero is the verdict word", coin.hero, "COORDINATED");
check("coin corner is the verdict, not a caller tier", coin.tier, "COORDINATED");
ok("no signals-flagged score", !JSON.stringify(coin).toLowerCase().includes("signals flagged"));
check("biggest holder first is the bundle", coin.cells[0].tone, "connected");
check("known caller second", coin.cells[1].tone, "caller");
check("top 10 fill is 9% exactly", coin.bars[0].fill, 0.09);
check("insider fill is 7.8% exactly", coin.bars[1].fill, 0.078);
check("top 10 tick is the 60% line", coin.bars[0].tick, 0.6);
check("insider tick is the 15% line", coin.bars[1].tick, 0.15);
check("top 10 words name the tick", coin.bars[0].tickLabel, "white tick = 60% caution");
check("insider words name the tick", coin.bars[1].tickLabel, "white tick = 15% flag");

const callerTiers = Object.values(CALLER_TIER) as string[];
const devTiers = Object.values(DEV_TIERS) as string[];
const coinTiers = Object.values(COIN_TIER) as string[];
ok("coin tiers do not reuse caller tiers", coinTiers.every((t) => !callerTiers.includes(t)));
ok("coin tiers do not reuse dev tiers", coinTiers.every((t) => !devTiers.includes(t)));
ok("caller tiers do not reuse dev tiers", callerTiers.every((t) => !devTiers.includes(t)));
check("clean coin badge", COIN_TIER.clean, "CLEAN");
check("caution coin badge", COIN_TIER.caution, "CAUTION");
check("danger coin badge", COIN_TIER.danger, "DANGER");

console.log("\nfit");
check("coordinated stays one word", heroLines("COORDINATED"), ["COORDINATED"]);
check("no red flags wraps", heroLines("NO RED FLAGS"), ["NO RED", "FLAGS"]);
check("migrated count wraps", heroLines("23 of 23 migrated"), ["23 of 23", "migrated"]);
check("a count that fits stays one line", displayLines("23 of 23"), ["23 of 23"]);
check("a long count stays one line", displayLines("0 of 350+"), ["0 of 350+"]);
check("a long verdict still wraps", displayLines("NO RED FLAGS"), ["NO RED", "FLAGS"]);
check("long caller phrase wraps", phraseLines("CLEANER THAN TRENCH"), ["CLEANER", "THAN TRENCH"]);
check("short phrase stays one line", phraseLines("MIGRATED"), ["MIGRATED"]);
check("verdict phrase stays one line", phraseLines("EXISTING FLAGS"), ["EXISTING FLAGS"]);
const desk = 210;
const fits = (chars: number, max = 56, min = 12) => squareGlyphPx(chars, desk, max, min) * chars * 1.05 <= desk + 0.5;
ok("coordinated fits the desktop panel", fits(11));
const wrapped = heroLines("NO RED FLAGS");
ok("wrapped verdict fits the desktop panel", fits(Math.max(...wrapped.map((l) => l.length))));
ok("dev count fits the desktop panel", fits("0 of 350+".length));
const phrase = phraseLines("CLEANER THAN TRENCH");
ok("wrapped phrase fits the desktop panel", fits(Math.max(...phrase.map((l) => l.length)), 16, 12));
ok("svg coordinated fits the panel", monoFontSize(11, 224, 16, 78) * 11 * 0.62 <= 224);
check("light tape takes ink", labelInk(TONE_FILL.insider), CARD.ground);
check("dark tape takes paper", labelInk(TONE_FILL.flat), CARD.ink);
check("blank tape takes paper", labelInk("none"), CARD.ink);

const svg = cardSvg(coin);
const geo = barGeometry(0.09, 0.6, SVG_TRACK_W);
ok("svg fill width is the value", svg.includes(`width="${geo.fillWidth}"`));
ok("svg tick is a 1px marker", svg.includes(`width="1" height="16"`));
ok("svg tick sits on the 60% line", svg.includes(`x="${(SVG_BODY_X + (geo.tickX ?? 0)).toFixed(2)}"`));
ok("svg coin card does not say HEAVY", !svg.includes("HEAVY"));
const heavy = callerCard({ handle: "x", wallet: "w", trust: { ...trust, grade: "F" }, tokens });
ok("svg caller card still says HEAVY for an F", cardSvg(heavy).includes("HEAVY"));

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.log(failures.join("\n"));
  process.exit(1);
}
