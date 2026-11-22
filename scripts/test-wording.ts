/**
 * Wording pack: the overlap-count bug, and a grep of the sentences the coin page, its API lines,
 * and its card actually render. Karma's own voice may not accuse. A third-party tag may stay
 * when the sentence names the source ("GMGN labels as bundlers").
 */
import { coinCard, COIN_TIER } from "../src/lib/karma/cards/coin-model";
import { tradingCoinFromScan } from "../src/lib/karma/cards/trading/coin";
import { tradingDevFromInput } from "../src/lib/karma/cards/trading/dev";
import { EXPLAIN } from "../src/lib/karma/cards/trading/explain";
import { devCard } from "../src/lib/karma/cards/model";
import { devTrust } from "../src/lib/karma/dev-karma";
import { solanaChips, solanaVerdict } from "../src/lib/karma/engine/verdict";
import type { CoinScan } from "../src/lib/karma/engine/coin";
import { finish, rewordLaunch, type LaunchCheck } from "../src/lib/karma/sources/launch-check";
import { unknownSafety } from "../src/lib/karma/sources/token-safety";
import { labelTags, type WalletLabels } from "../src/lib/karma/wallet-labels";
import { TERMS } from "../src/lib/karma/terms";
import {
  COIN_SECTION_BLURBS,
  DEV_HISTORY_NO_LIST,
  DEV_HISTORY_READING,
  DEV_HISTORY_UNAVAILABLE,
  buyerRecordCopy,
  closingRead,
  coordinationLead,
  crowdReadout,
  crowdSampleRead,
  deployerSeededRead,
  devLaunchShareCopy,
  freshWalletsCopy,
  gmgnLabelsLine,
  jitoTipCopy,
  noCoordinationLead,
  overlapCopy,
  quietLaunchCopy,
  quoteTransferCopy,
  relatedWalletLink,
  relatedWalletsLabel,
  repeatBuyerCopy,
  sharedFunderRead,
  tokenSafetyCopy,
  verdictLead,
  HOLDERS_NOT_SCANNED,
  HOLDERS_SCANNING,
  INSIDERS_NONE,
  LAUNCH_ELSEWHERE,
  LAUNCH_TOO_FAR,
  LAUNCH_UNREADABLE,
  READ_GAVE_UP,
  couldntReadLine,
  deeperScanLine,
  holdersScanFailed,
} from "../src/lib/karma/read-copy";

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

/** Drop an attributed third-party tag, then look for Karma speaking in its own voice. */
const ATTRIBUTED = /\b(?:GMGN|KOLScan) labels as [^.;]*/gi;
const BANNED = /\b(crews?|bundled|bundlers?|cabals?|scams?|ruggers?|recycled|manufactured|sybils?)\b/gi;
const COIN_WORD = /\b(clean|safe)\b/gi;

function voice(s: string): string {
  return s.replace(ATTRIBUTED, " ").replace(/\btoken safety\b/gi, "token check");
}
function hits(s: string): string[] {
  const v = voice(s);
  return [...(v.match(BANNED) ?? []), ...(v.match(COIN_WORD) ?? [])];
}

console.log("\nR2 overlap count");
const top = { mint: "GqaP1111111111111111111111111111111111pump", shared: ["a", "b", "c", "d", "e"] };
const rest = Array.from({ length: 11 }, (_, i) => ({
  mint: `Other${i}111111111111111111111111111111111pump`,
  shared: i % 2 ? ["a", "b"] : ["a", "b", "c"],
}));
const overlaps = [top, ...rest];
const verdict = overlapCopy(overlaps, "verdict")!;
const launch = overlapCopy(overlaps, "launch")!;
ok("verdict names the top overlap, not every launch", verdict.includes("5 of them bought GqaP"));
ok("verdict counts the other launches separately", verdict.includes("2 or more of them bought 11 other launches together"));
ok("verdict does not say 5 wallets bought all 12", !/5 of them bought 12/.test(verdict) && !verdict.includes("known crew"));
ok("launch line uses the same 5 and the same 11", launch.includes("5 of these block-0 buyers") && launch.includes("11 other launches"));
ok("launch line does not recycle the old accusation", !/bundled|recycled|crew/i.test(launch));
ok("api overlap is per launch", overlaps.every((o, i) => (i === 0 ? o.shared.length === 5 : o.shared.length === 2 || o.shared.length === 3)));
const one = overlapCopy([top], "verdict")!;
ok("one shared launch does not invent a second count", one.includes("5 of them bought GqaP") && !/\d+ other launch/.test(one));

console.log("\nbanned words in rendered copy");
ok("the grep catches Karma's own voice", hits("known crew").includes("crew") && hits("token safety: clean").some((w) => /clean/i.test(w)));
ok("an attributed GMGN tag is allowed", hits("GMGN labels: 278 wallets GMGN labels as bundlers").length === 0);
ok("KOLScan attribution is allowed", hits("KOLScan labels as bundler").length === 0);
ok("token safety is not the word safe", hits("token safety: mint and freeze authority revoked").length === 0);

const rendered: string[] = [
  verdict,
  launch,
  one,
  repeatBuyerCopy(2),
  jitoTipCopy(1),
  jitoTipCopy(3),
  quietLaunchCopy(),
  buyerRecordCopy(3, 10),
  buyerRecordCopy(1, 10),
  devLaunchShareCopy(4, 9),
  freshWalletsCopy(12, 6.2, 12),
  freshWalletsCopy(12, 6.2, 4),
  relatedWalletsLabel(7, 10, 27),
  relatedWalletLink(7),
  gmgnLabelsLine({ kol: 2, sniper: 4, bundler: 278, rat_trader: 4 }, 0.2)!,
  sharedFunderRead(6, 12.5, 1, true),
  deployerSeededRead("40+", 80, true, 12),
  crowdSampleRead(28, 214, false, 68, 10, 9, 19, 1),
  crowdReadout(68, 10, 28, 214, 1),
  crowdReadout(20, 8, 28, 214, 0),
  coordinationLead("6 of the holders are one actor"),
  noCoordinationLead(40),
  closingRead("heavy"),
  closingRead("thin"),
  closingRead("quiet"),
  verdictLead("ok", 0, 0)!,
  verdictLead("danger", 2, 1)!,
  verdictLead("careful", 0, 1)!,
  DEV_HISTORY_NO_LIST,
  DEV_HISTORY_READING,
  DEV_HISTORY_UNAVAILABLE,
  HOLDERS_NOT_SCANNED,
  HOLDERS_SCANNING,
  INSIDERS_NONE,
  LAUNCH_ELSEWHERE,
  LAUNCH_TOO_FAR,
  LAUNCH_UNREADABLE,
  READ_GAVE_UP,
  holdersScanFailed("the chain closed the read"),
  deeperScanLine(["callers", "holders"]),
  couldntReadLine("holders", READ_GAVE_UP),
  ...Object.values(COIN_SECTION_BLURBS).map((b) => b[0]),
  ...["DANGER", "CAREFUL", "NO RED FLAGS", "READING", "NO RECORD", "PARTLY READ", "COORDINATED", "CAUTION", "CLEAN"].map((k) => TERMS[k].says),
  ...Object.values(COIN_TIER),
];

const quote = quoteTransferCopy(
  [
    { to: "6dUTxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxBuBw", mint: "TTWofwAge91oFhZs7kpQdyrVRkmevgM88xijGvQFbKo", amount: 25.994176 },
    { to: "DZCDxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxXFtL", mint: "TTWofwAge91oFhZs7kpQdyrVRkmevgM88xijGvQFbKo", amount: 25.994176 },
    { to: "Ajqkxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx6J9t", mint: "TTWofwAge91oFhZs7kpQdyrVRkmevgM88xijGvQFbKo", amount: 25.994176 },
  ],
  "AMC",
);
rendered.push(quote.line, quote.detail);
ok("transfer line does not print six decimals", !/\d\.\d{6}/.test(quote.line) && quote.line.includes("$AMC") && quote.line.includes("3 wallets"));
ok("rounded amount is the detail, not a motive", quote.detail.includes("25.99") && !/pre-fund/i.test(`${quote.line} ${quote.detail}`));

const safetyPass = tokenSafetyCopy({ program: "spl", severity: "clean", risks: [], checked: true });
const safetyRisk = tokenSafetyCopy({
  program: "token2022",
  severity: "danger",
  risks: ["freeze authority active — your tokens can be frozen"],
  checked: true,
});
const safetyFail = tokenSafetyCopy(unknownSafety("the token account could not be read"));
const safetyLegacy = tokenSafetyCopy({ program: "other", severity: "clean", risks: [] });
rendered.push(safetyPass.line, safetyRisk.line, safetyFail.line, safetyFail.reason ?? "", safetyLegacy.line);
ok("a pass names what was checked", safetyPass.state === "pass" && safetyPass.line.includes("mint and freeze authority revoked"));
ok("a failure lists the risk", safetyRisk.state === "risk" && safetyRisk.line.includes("freeze authority active"));
ok("a failed read is not a pass", safetyFail.state === "unchecked" && safetyFail.line === "token safety: not checked");
ok("a stored other/clean miss is not a pass", safetyLegacy.state === "unchecked");

const base: Omit<LaunchCheck, "score" | "lines"> = {
  version: "launch-v3",
  mint: "Mint111111111111111111111111111111111111111",
  checked_at: 1,
  creation: {
    signature: "sig",
    slot: 1,
    block_time: 1,
    fee_payer: "Dev111111111111111111111111111111111111111",
    third_party_sol: [],
    quote_funding: [],
  },
  launchpad: "pump.fun",
  creation_kind: "launch",
  slot_buyers: [
    { wallet: "Dev111111111111111111111111111111111111111", pct: 1, is_dev: true, exited_in_s: null, traced: true, paid_jito_tip: false },
    { wallet: "Buy111111111111111111111111111111111111111", pct: 1, is_dev: false, exited_in_s: null, traced: true, paid_jito_tip: true },
  ],
  others_pct: 1,
  dev_pct: 1,
  next_slots: null,
  cosigned: [],
  jito_tips: 1,
  fast_exits: 0,
  metadata: { uri_host: null, image_host: null, twitter: null, website: null, telegram: null, fingerprint: null, symbol: null },
  not_evaluated: [],
};
const jito = finish(base, ["Buy111111111111111111111111111111111111111"]);
rendered.push(...jito.lines, ...(jito.detail_lines ?? []));
ok("jito line stays in the main list and does not say bundled", jito.lines.some((l) => l.includes("paid a Jito tip to land its buy in the same block")));
const stale = rewordLaunch({
  ...jito,
  lines: ["1 creation-block buyer paid a Jito tip (a bundled transaction)."],
});
rendered.push(...stale.lines);
ok("a stored launch is reworded without a new chain read", stale.lines.some((l) => l.includes("paid a Jito tip to land its buy in the same block")) && !stale.lines.some((l) => /bundled/i.test(l)));

const trust = devTrust({ dumps: 4, bought: 10, bundles: 3, checked: 8, graduated: 1, settled: 10, drew: 6 });
if (trust) rendered.push(trust.verdict);
const heavy = devTrust({ dumps: 2, bought: 10, bundles: 8, checked: 8, graduated: 1, settled: 10, drew: 6 });
if (heavy) rendered.push(heavy.verdict);

const now = Math.floor(Date.now() / 1000);
const labels: WalletLabels = new Map([
  ["bundler", { coins: new Set(["a", "b", "c"]), at: now }],
  ["renowned", { coins: new Set(["a"]), at: now }],
]);
const tagged = labelTags(labels, now);
rendered.push(...tagged.bad, ...tagged.other);
ok("holder tags attribute GMGN", tagged.bad.some((t) => t.startsWith("GMGN labels as bundler")));

const scan = {
  mint: "mint",
  chain: "solana",
  symbol: "LMAO",
  name: "LMAO!",
  logo_url: null,
  checked_at: 0,
  eligible: true,
  refusal_reasons: [],
  provisional: false,
  age_seconds: 3600,
  volume_24h_usd: 0,
  holders: [
    { wallet: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", pct_supply: 8, kind: "wallet", handle: null, verified: false, source_url: null, grade: null, title: null, wallet_age_days: 2, funder: "funder", funded_sol: 1, bundle_id: 1 },
  ],
  bundles: [],
  creator: null,
  creator_fanout: null,
  dev: null,
  market: null,
  evm_holder_book: null,
  chart_ref: null,
  holder_sample: {
    sampled: 28,
    population: 214,
    known: 2,
    real: 7,
    fresh: 10,
    farmed: 9,
    shared_funders: 1,
    manufactured_pct: 0.68,
    band: 0.1,
    escalated: false,
    members: [],
  },
  token_safety: { program: "spl", severity: "clean", risks: [], checked: true },
  holder_clusters: [],
  holder_entry: null,
  summary: {
    top_n: 1,
    pct_kol: 0,
    pct_bad_kol: 0,
    pct_fresh: 12,
    pct_bundled: 8,
    pct_unknown: 80,
    pct_infra_excluded: 0,
    top1_pct: 8,
    top5_pct: 8,
    top10_pct: 8,
    holder_count: 214,
    signals: [],
    verdict: "",
    readout: [],
  },
} as unknown as CoinScan;
const glance = solanaVerdict(scan, scan.summary!);
const chips = solanaChips(scan, scan.summary!, glance);
rendered.push(...chips.map((c) => c.text));
const freshOnly = {
  ...scan,
  holders: scan.holders.map((h) => ({ ...h, bundle_id: null })),
  holder_sample: null,
  summary: { ...scan.summary!, pct_fresh: 12, pct_bundled: 0 },
} as CoinScan;
ok("fresh share alone does not set the verdict", solanaVerdict(freshOnly, freshOnly.summary!).verdict === "clean");
ok("crowd chip does not say manufactured", chips.some((c) => c.text.includes("no history")) && !chips.some((c) => /manufactured/i.test(c.text)));
const card = coinCard(scan)!;
rendered.push(card.hero, card.score, card.sub, card.tapeTitle, ...card.lines, ...card.bars.flatMap((b) => [b.label, b.tickLabel ?? "", b.countLabel, b.note ?? ""]), ...card.legend.map((l) => l.label));
ok("card states the token check instead of clean", card.sub.includes("mint and freeze authority revoked"));

const devView = devCard({
  wallet: "Dev111111111111111111111111111111111111111",
  launches: 4,
  capped: false,
  graduated: 1,
  alive: 1,
  holdsPct: 0,
  ageLabel: null,
  trust: null,
  history: [{ mint: "a", symbol: "A", pct_bundled: 12.4 }],
  historyNote: DEV_HISTORY_NO_LIST,
});
rendered.push(devView.hero, devView.score, devView.tapeTitle, devView.tapeNote, devView.emptyTape ?? "", ...devView.lines, ...devView.legend.map((l) => l.label));

const trading = tradingCoinFromScan(scan);
rendered.push(JSON.stringify(trading));
rendered.push(JSON.stringify(tradingDevFromInput({
  wallet: "Dev111111111111111111111111111111111111111",
  computedAt: 1_700_000_000,
  launches: 4,
  capped: false,
  read: 4,
  settled: 4,
  drew: 1,
  dumps: 1,
  bought: 1,
  grade: "C",
  verdict: "1 of 4 settled launches drew buyers.",
  standing: null,
  dumpVsMarket: 1,
  alive: 1,
  recent: [{ symbol: "A", ath_usd: 12000, created: 1_700_000_000, drew_buyers: true, settled: true }],
})));
rendered.push(...Object.values(EXPLAIN).flatMap((e) => [e.title, e.means, e.how, e.source, e.caveats]));

const bad = rendered.flatMap((line) => hits(line).map((word) => `${word} in: ${line}`));
ok("rendered coin copy has no banned first-person words", bad.length === 0, bad.slice(0, 8).join(" | "));

console.log("\nresult");
if (failures.length) {
  console.log(`\n${failures.length} failed, ${pass} passed`);
  process.exit(1);
}
console.log(`\n${pass} passed`);
