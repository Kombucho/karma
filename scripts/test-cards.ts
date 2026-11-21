/**
 * Card-model checks. No network. Locks the rules the v2 cards are not allowed to break:
 * real outcomes (a missing one is pending, never held), plain questions, and no invented score.
 */
import { readFileSync } from "node:fs";
import { callerBasis, callerCard, callerTape, callerTone, isPlatformDeployer, migratedLead, devCard, missingWithoutPending, CALLER_TIER, DEV_TIERS } from "../src/lib/karma/cards/model";
import { coinCard, COIN_TIER } from "../src/lib/karma/cards/coin-model";
import { heroLines, displayLines, phraseLines, squareGlyphPx, monoFontSize, barGeometry } from "../src/lib/karma/cards/layout";
import { labelInk, CARD, TONE_FILL } from "../src/lib/karma/cards/palette";
import { cardSvg, SVG_BODY_X, SVG_TRACK_W } from "../src/lib/karma/cards/svg";
import type { TokenReceipt, Trust, WalletReport } from "../src/lib/karma/data";
import type { CoinScan } from "../src/lib/karma/engine/coin";
import { hadTwoXShot, isBadForFollower, isDumped, isRugged, scoredTrust } from "../src/lib/karma/engine/rules";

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
  tok({ label: "WIN", mint: "w", copy_peak_multiple: 3 }),
  tok({ dumped: true, label: "WIN", mint: "d" }),
  tok({ rugged: true, label: "LOSS", mint: "r" }),
  tok({ label: "NEUTRAL", mint: "f" }),
];
check("grouped dump, rug, win, flat — not input order", callerTape(tokens), ["dump", "rug", "win", "flat"]);
check("a settled loss is not held", callerTone(tok({ label: "LOSS", copy_peak_multiple: 4 })), "loss");
check("an open call with a 2× peak is pending", callerTone(tok({ status: "incomplete", label: null, copy_peak_multiple: 4 })), "pending");
check("a scored call with no label is pending", callerTone(tok({ label: null })), "pending");

const view = callerCard({ handle: "CryptoCurb", wallet: "5hh7UE6i2BtyCvaMMadS71wFwK88JRmtRTfXkjZ3CHvF", trust, tokens });
check("corner is the card kind", view.tier, "CALLER");
const fixtureRead = scoredTrust(tokens);
check("the letter is the engine grade", view.hero, fixtureRead?.grade ?? null);
check("no slogan under the letter", view.phrase, "");
ok("no CURSED tier", !Object.values(CALLER_TIER).some((t) => /cursed/i.test(t)));
ok("caller card has no jev", !JSON.stringify(view).toLowerCase().includes("jev"));
check("dump bar counts dumped tokens", view.bars[0].countLabel, "1 of 4");
check("rug bar counts rugged tokens", view.bars[1].countLabel, "1 of 4");
check("2x bar counts settled peaks", view.bars[2].countLabel, "1 of 4");
ok("2x bar does not dismiss itself", view.bars[2].note == null);
check("follow line is the engine verdict", view.score.startsWith(fixtureRead?.verdict ?? "missing"), true);
ok("follow line does not say safe to follow", !/safe to follow/i.test(view.score));
check("comparison is the base rate, not this caller", view.bars[0].tickLabel, "most callers: about 1 in 5");
ok("default basis stays calls", view.sub.includes("caller") && view.sub.includes("4 settled"));
const banned = ["trench", "top tier", "chad", "graded calls", "shown, not scored", "white tick", "range"];
for (const word of banned) ok(`caller card drops “${word}”`, !JSON.stringify(view).toLowerCase().includes(word));
const fomo = callerCard({ handle: null, wallet: "Fomo111111111111111111111111111111111111", trust, tokens, basis: "fomo" });
check("undoxxed fomo wallet keeps the fomo name", fomo.name, "Fomo wallet");
ok("fomo card names the record", fomo.sub.startsWith("Fomo") && fomo.tapeTitle === "4 Fomo calls");
check("fomo basis", callerBasis({ kind: "apes", venue: "fomo" }), "fomo");
check("ape basis", callerBasis({ kind: "apes" }), "apes");
check("callout basis", callerBasis({ kind: "callouts" }), "calls");
const open = callerCard({
  handle: "x",
  wallet: "w",
  trust,
  tokens: [...tokens, tok({ status: "incomplete", label: null, copy_peak_multiple: 3, mint: "open" })],
});
check("open 2× is not a win square", open.cells.filter((c) => c.tone === "win").length, 1);
check("open 2× is pending", open.cells.filter((c) => c.tone === "pending").length, 1);
ok("open 2× is named and not counted", !!open.bars[2].note?.includes("Not counted"));
check("outcomes match the tokens", missingWithoutPending(open, [...tokens, tok({ status: "incomplete", label: null, copy_peak_multiple: 3, mint: "open" })]), null);

console.log("\ndev");
check("70/69 is a platform", isPlatformDeployer(70, 69), true);
check("10/70 is not", isPlatformDeployer(70, 10), false);
check("19/19 is too small to call a platform", isPlatformDeployer(19, 19), false);
check("migrated lead", migratedLead(10, 70), "10 of 70 migrated");
// pump.fun's launch total is exact; graduated is counted over the coins read (rules.launchBase).
check("capped lead, sample size unknown, is a floor", migratedLead(10, 70, true), "at least 10 of 70 migrated");
check("sampled lead counts over the sample", migratedLead(23, 624, true, 100), "23 of 100 checked migrated");
check("a launchpad read through a sample is still a launchpad", isPlatformDeployer(5000, 95, 100), true);
check("without the sample it reads as 2%", isPlatformDeployer(5000, 95), false);

const platform = devCard({
  wallet: "Platform1111111111111111111111111111111111",
  launches: 70, capped: false, graduated: 69, alive: 40, holdsPct: 0, ageLabel: "aged wallet",
  trust: null, history: [], historyNote: "none stored",
});
check("platform tier", platform.tier, "PLATFORM");
ok("platform does not celebrate a personal grade", platform.lines.some((line) => line.includes("launchpad")));
check("platform hero is the count", platform.hero, "69 of 70");
check("platform has no second slogan", platform.phrase, "");
check("platform says how many reached a market", platform.score, "69 of 70 launches reached a public market.");
check("migrate question", platform.bars[0].label, "Reached a public market?");
check("migrate comparison is the dev base rate", platform.bars[0].tickLabel, "most devs: about 1 in 13");
ok("migrate bar is not dismissed", platform.bars[0].note == null);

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
check("no launch list has no second badge", noList.phrase, "");
ok("no launch list does not say mixed shipper", noList.tier !== "MIXED SHIPPER");
const tiny = devCard({
  wallet: "Tiny1111111111111111111111111111111111111",
  launches: 350, capped: true, graduated: 1, alive: null, holdsPct: null, ageLabel: null,
  history: [], historyNote: "none stored",
});
check("a capped count without its sample is a floor", tiny.score, "350 launches. At least 1 reached a public market.");
check("capped hero without its sample is a floor", tiny.hero, "at least 1 of 350");
const sampled = devCard({
  wallet: "Samp1111111111111111111111111111111111111",
  launches: 624, capped: true, read: 100, graduated: 23, alive: null, holdsPct: null, ageLabel: null,
  history: [], historyNote: "none stored",
});
check("sampled score names the sample", sampled.score, "624 launches. Of the 100 Karma could check, 23 reached a public market.");
check("sampled hero counts over the sample", sampled.hero, "23 of 100 checked");
const oneLaunch = devCard({
  wallet: "One11111111111111111111111111111111111111",
  launches: 1, capped: false, graduated: 1, alive: 1, holdsPct: 0, ageLabel: "6d old",
  history: [], historyNote: "No recent launches on the list.",
});
check("one launch is a first launch", oneLaunch.tier, "FIRST LAUNCH");
ok("one launch is singular", oneLaunch.score.includes("Launched 1 coin"));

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
check("coin corner is the card kind, not a second verdict", coin.tier, "COIN");
check("coin has no slogan under the verdict", coin.phrase, "");
ok("no signals-flagged score", !JSON.stringify(coin).toLowerCase().includes("signals flagged"));
ok("coin card drops bundle jargon", !JSON.stringify(coin).toLowerCase().includes("sybil") && !JSON.stringify(coin).toLowerCase().includes("larper"));
check("biggest holder first is the bundle", coin.cells[0].tone, "connected");
check("known caller second", coin.cells[1].tone, "caller");
check("top 10 fill is 9% exactly", coin.bars[0].fill, 0.09);
check("insider fill is 7.8% exactly", coin.bars[1].fill, 0.078);
check("top 10 tick is the 60% line", coin.bars[0].tick, 0.6);
check("insider tick is the 15% line", coin.bars[1].tick, 0.15);
check("top 10 question", coin.bars[0].label, "Do the biggest 10 wallets hold most of it?");
check("top 10 words name the line", coin.bars[0].tickLabel, "we look twice above 60%");
check("insider words name the line", coin.bars[1].tickLabel, "we flag this above 15%");
ok("score leads with why it is not clean", coin.score.startsWith(`${coin.lines[0][0].toUpperCase()}${coin.lines[0].slice(1)}.`));
ok("score uses the scan percents", coin.score.endsWith("The biggest 10 wallets hold 9% of the supply. Early buyers that look like insiders hold 7.8%."));
check("legend counts the squares", coin.legend.map((item) => item.label).sort(), ["bought together 1", "known caller 1"]);

const callerTiers = Object.values(CALLER_TIER) as string[];
const devTiers = Object.values(DEV_TIERS) as string[];
const coinTiers = Object.values(COIN_TIER) as string[];
ok("coin tiers do not reuse caller tiers", coinTiers.every((t) => !callerTiers.includes(t)));
ok("coin tiers do not reuse dev tiers", coinTiers.every((t) => !devTiers.includes(t)));
ok("caller tiers do not reuse dev tiers", callerTiers.every((t) => !devTiers.includes(t)));
check("quiet coin badge does not say clean", COIN_TIER.clean, "NO RED FLAGS");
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
check("dark tape takes paper", labelInk(TONE_FILL.pending), CARD.ink);
check("held grey takes ink", labelInk(TONE_FILL.flat), CARD.ground);
check("blank tape takes paper", labelInk("none"), CARD.ink);

const svg = cardSvg(coin);
const geo = barGeometry(0.09, 0.6, SVG_TRACK_W);
ok("svg fill width is the value", svg.includes(`width="${geo.fillWidth}"`));
ok("svg tick is a 1px marker", svg.includes(`width="1" height="16"`));
ok("svg tick sits on the 60% line", svg.includes(`x="${(SVG_BODY_X + (geo.tickX ?? 0)).toFixed(2)}"`));
ok("svg coin card does not say HEAVY", !svg.includes("HEAVY"));
const dumped = Array.from({ length: 12 }, (_, i) => tok({ mint: `dump-${i}`, dumped: true, label: "DUMP" }));
const heavy = callerCard({ handle: "x", wallet: "w", trust, tokens: dumped });
ok("an F card shows the letter, not HEAVY", heavy.hero === "F" && cardSvg(heavy).includes(">F<") && !cardSvg(heavy).includes("HEAVY"));
const callerSvg = cardSvg(view);
ok("svg score keeps the verdict", !!fixtureRead && callerSvg.includes(fixtureRead.verdict.slice(0, 24).trim()));
ok("empty phrase is not an em dash", !cardSvg(view).includes(">—<"));

console.log("\nreal wallets");
function loadReport(wallet: string): WalletReport {
  return JSON.parse(readFileSync(new URL(`../validation/${wallet}.json`, import.meta.url), "utf8")) as WalletReport;
}
/** Same mint rule as the card: a settled copy wins, otherwise the earliest. */
function settledRows(rows: TokenReceipt[]): TokenReceipt[] {
  const m = new Map<string, TokenReceipt>();
  for (const t of rows) {
    const prev = m.get(t.mint);
    if (!prev) {
      m.set(t.mint, t);
      continue;
    }
    const prevScored = prev.status === "scored";
    const nextScored = t.status === "scored";
    if (nextScored && !prevScored) m.set(t.mint, t);
    else if (nextScored === prevScored && (t.entry_time ?? 0) < (prev.entry_time ?? 0)) m.set(t.mint, t);
  }
  return [...m.values()].filter((t) => t.status === "scored");
}

const pscl = loadReport("2J2rtMBRLxAbFkSLgrsuSNN8N5KMTJVaRTdnGfbZ5Vjw");
const psclCard = callerCard({ handle: pscl.handle, wallet: pscl.wallet, trust: pscl.trust!, tokens: pscl.tokens });
const psclSettled = settledRows(pscl.tokens);
check("DEV_pscl outcomes are all on the card", missingWithoutPending(psclCard, pscl.tokens), null);
check("DEV_pscl dumps", psclCard.bars[0].countLabel, `${psclSettled.filter(isDumped).length} of ${psclSettled.length}`);
check("DEV_pscl money bar is the calls that cost followers", psclCard.bars[1].countLabel, `${psclSettled.filter(isBadForFollower).length} of ${psclSettled.length}`);
check("DEV_pscl 2x", psclCard.bars[2].countLabel, `${psclSettled.filter(hadTwoXShot).length} of ${psclSettled.length}`);
// v5: timed from their trades, pscl sold into followers on 28 of 30 calls (v4 read this record as "0 dumps").
check("DEV_pscl dump count", psclSettled.filter(isDumped).length, 28);
check("DEV_pscl rug count", psclSettled.filter(isRugged).length, 0);
check("DEV_pscl 2x count", psclSettled.filter(hadTwoXShot).length, 0);
check("DEV_pscl settled", psclSettled.length, 30);
check("DEV_pscl losses", psclCard.cells.filter((c) => c.tone === "loss").length, 2);
check("DEV_pscl sold-into squares", psclCard.cells.filter((c) => c.tone === "dump").length, 28);
check("DEV_pscl pending", psclCard.cells.filter((c) => c.tone === "pending").length, 30);
const psclRead = scoredTrust(pscl.tokens);
check("DEV_pscl letter is the engine grade", psclCard.hero, psclRead?.grade ?? null);
ok("DEV_pscl is not an S or an A", psclRead?.grade !== "S" && psclRead?.grade !== "A");
ok("DEV_pscl says it sold into followers", psclCard.score.includes("Sold into you on 28 of 30 calls."));
ok("DEV_pscl does not say safe to follow", !/safe to follow/i.test(psclCard.score));
ok("DEV_pscl sample line", psclCard.score.includes("a solid sample") && psclCard.score.includes("30 calls are still open"));
const held = { ...psclCard, cells: psclCard.cells.map((c) => (c.tone === "pending" ? { tone: "flat" } : c)) };
const missing = missingWithoutPending(held, pscl.tokens);
ok("pending painted as held fails", !!missing && missing.includes("pending"));

const putrickk = loadReport("AVjEtg2ECYKXYeqdRQXvaaAZBjfTjYuSMTR4WLhKoeQN");
const putCard = callerCard({ handle: putrickk.handle, wallet: putrickk.wallet, trust: putrickk.trust!, tokens: putrickk.tokens });
const putSettled = settledRows(putrickk.tokens);
const putDumps = putSettled.filter(isDumped).length;
check("Putrickk outcomes are all on the card", missingWithoutPending(putCard, putrickk.tokens), null);
check("Putrickk dump bar is the dumped tokens", putCard.bars[0].countLabel, `${putDumps} of ${putSettled.length}`);
check("Putrickk money bar is the calls that cost followers", putCard.bars[1].countLabel, `${putSettled.filter(isBadForFollower).length} of ${putSettled.length}`);
check("Putrickk 2x bar is the settled peaks", putCard.bars[2].countLabel, `${putSettled.filter(hadTwoXShot).length} of ${putSettled.length}`);
ok("Putrickk has real dumps", putDumps > 0);
ok("Putrickk dump squares match the bar", putCard.cells.filter((c) => c.tone === "dump").length === putDumps);
const putRead = scoredTrust(putrickk.tokens);
check("Putrickk letter is the engine grade", putCard.hero, putRead?.grade ?? null);
ok("Putrickk stays D or F", putRead?.grade === "D" || putRead?.grade === "F");
ok("Putrickk does not say safe to follow", !/safe to follow/i.test(putCard.score));
const followCounts = [...putCard.score.matchAll(/(\d+) of (\d+)/g)];
ok("no follow count exceeds the calls it is of", followCounts.length > 0 && followCounts.every((m) => Number(m[1]) <= Number(m[2])));
const curb = loadReport("5hh7UE6i2BtyCvaMMadS71wFwK88JRmtRTfXkjZ3CHvF");
const curbCard = callerCard({ handle: curb.handle, wallet: curb.wallet, trust: curb.trust!, tokens: curb.tokens });
const curbRead = scoredTrust(curb.tokens);
check("CryptoCurb letter is the engine grade", curbCard.hero, curbRead?.grade ?? null);
// v5: an S here is earned (never sold into followers in 23 calls, 9 could have doubled, 11 cost money vs a 74% norm).
ok("CryptoCurb S is earned on both axes", curbRead?.grade !== "S" || (curbRead.dump_vs_market <= 0.6 && curbRead.bad_vs_market < 0.9 && curbRead.n >= 15));
ok("CryptoCurb does not say safe to follow", !/safe to follow/i.test(curbCard.score));
const putSvg = cardSvg(putCard);
ok("share image keeps the unsettled 2x warning", putSvg.includes("Not counted") && putSvg.includes("until they settle."));

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) {
  console.log(failures.join("\n"));
  process.exit(1);
}
