import type { CoinScan } from "../../engine/coin";
import { evmChips, evmVerdict, solanaChips, solanaVerdict, type Verdict } from "../../engine/verdict";
import { SCORING } from "../../scoring.config";
import { gmgnLabelsLine, tokenSafetyCopy } from "../../read-copy";
import type { TradingModel } from "./types";
import { agoLabel, asSentence, cardVoice, pct1, readStamp, serialOf, shortAddr, splitSquares, usdShort } from "./voice";

/**
 * Coin trading card from a stored scan. Verdict words come from solanaVerdict / evmVerdict.
 * This file does not decide a new verdict.
 */

const WORD: Record<Verdict, { word: string; frame: TradingModel["frame"] }> = {
  danger: { word: "DANGER", frame: "danger" },
  caution: { word: "CAREFUL", frame: "careful" },
  coordinated: { word: "COORDINATED", frame: "careful" },
  clean: { word: "NO RED FLAGS", frame: "nrf" },
};

function relatedSet(scan: CoinScan): Set<string> {
  const ids = new Set<string>();
  for (const c of scan.holder_clusters ?? []) {
    for (const w of c.members) ids.add(w);
    if (c.funder) ids.add(c.funder);
  }
  for (const h of scan.holders) if (h.bundle_id !== null) ids.add(h.wallet);
  return ids;
}

/** Same wallet filter as entryCohort in holder-entry.ts. Related wallets are removed so a square is only one colour. */
function insiderSet(scan: CoinScan, related: Set<string>): Set<string> {
  const en = scan.holder_entry;
  if (!en) return new Set();
  const cfg = SCORING.coin;
  const firstDay = new Set(
    en.entries.filter((e) => e.after_launch_s === null || e.after_launch_s <= cfg.entryFreshCohortSeconds).map((e) => e.wallet),
  );
  const routed = new Set(en.routers.flatMap((r) => (r.members.length >= 2 ? r.members : r.members.filter((w) => firstDay.has(w)))));
  const sniper = (e: (typeof en.entries)[number]) => e.after_launch_s !== null && e.after_launch_s <= cfg.entrySniperSeconds;
  const earlyFresh = (e: (typeof en.entries)[number]) => e.fresh_at_entry && (e.after_launch_s === null || e.after_launch_s <= cfg.entryFreshCohortSeconds);
  const ids = new Set<string>();
  for (const e of en.entries) {
    if (related.has(e.wallet)) continue;
    if (sniper(e) || earlyFresh(e) || routed.has(e.wallet)) ids.add(e.wallet);
  }
  return ids;
}

function sumPct(rows: Array<{ wallet: string; pct_supply: number }>, ids: Set<string>): number {
  let n = 0;
  const seen = new Set<string>();
  for (const h of rows) {
    if (!ids.has(h.wallet) || seen.has(h.wallet)) continue;
    seen.add(h.wallet);
    n += h.pct_supply;
  }
  return n;
}

export function tradingCoinFromScan(scan: CoinScan, nowMs = Date.now()): TradingModel {
  const chain = scan.chain === "evm" ? "evm" : "solana";
  const s = scan.summary;
  const partial = !!scan.partial || !s;
  const glance = s ? (chain === "evm" && scan.market ? evmVerdict(scan, s, scan.market) : solanaVerdict(scan, s)) : null;
  const chips = s && glance ? (chain === "evm" && scan.market ? evmChips(scan, s, scan.market, glance as ReturnType<typeof evmVerdict>) : solanaChips(scan, s, glance)) : [];
  const bad = chips.filter((c) => c.bad);
  const mapped = !glance || partial ? { word: partial && glance?.verdict === "clean" ? "PARTLY READ" : glance ? WORD[glance.verdict].word : "PARTLY READ", frame: partial ? "partial" as const : glance ? WORD[glance.verdict].frame : "partial" as const } : WORD[glance.verdict];
  const frame = partial ? "partial" : mapped.frame;
  const word = partial ? "PARTLY READ" : mapped.word;

  const related = relatedSet(scan);
  const insider = insiderSet(scan, related);
  const top10 = [...scan.holders].sort((a, b) => b.pct_supply - a.pct_supply).slice(0, 10);
  const topIds = new Set(top10.filter((h) => !related.has(h.wallet) && !insider.has(h.wallet)).map((h) => h.wallet));
  const book = scan.holders.length > 0;
  const relatedPct = book ? sumPct(scan.holders, related) : null;
  const insiderPct = scan.holder_entry ? sumPct(scan.holder_entry.entries, insider) : null;
  const topPct = book ? sumPct(scan.holders, topIds) : null;
  const squares = book && relatedPct != null && topPct != null ? splitSquares({ related: relatedPct, insider: insiderPct ?? 0, top: topPct }) : null;

  const safety = tokenSafetyCopy(scan.token_safety);
  const security =
    safety.state === "unchecked" ? `not checked · ${safety.reason ?? "the check did not run"}` : cardVoice(safety.line.replace(/^token safety:\s*/i, ""));

  const reason = !s
    ? "The holder scan has no summary yet, so this card is only partly read."
    : bad.length
      ? asSentence(bad[0].text)
      : `The holder scan did not flag a warning. The biggest 10 wallets hold ${pct1(s.top10_pct)}.`;

  const gmgn = scan.gmgn
    ? gmgnLabelsLine(
        {
          kol: scan.gmgn.counts?.kol,
          sniper: scan.gmgn.counts?.sniper,
          bundler: scan.gmgn.counts?.bundler,
          rat_trader: scan.gmgn.counts?.rat_trader,
        },
        scan.gmgn.rates?.bot_degen ?? null,
      )
    : null;

  const relatedN = book ? new Set([...related].filter((w) => scan.holders.some((h) => h.wallet === w))).size : 0;
  const mcap = usdShort(scan.market?.mcap_usd ?? null);
  const ticker = scan.symbol ? `$${scan.symbol.replace(/^\$/, "")}` : shortAddr(scan.mint);
  const when = `${readStamp(scan.checked_at)}. Holder scan ${agoLabel(scan.checked_at, nowMs)}.`;

  const legend = [
    { tone: "related" as const, label: "related wallets", id: "coin.grid.related" },
    { tone: "insider" as const, label: "insider-shaped", id: "coin.grid.insider" },
    { tone: "top" as const, label: "other top 10", id: "coin.grid.top" },
    { tone: "rest" as const, label: "everyone else", id: "coin.grid.rest" },
  ].filter((row) => !squares || squares.includes(row.tone) || row.tone === "rest");

  return {
    kind: "coin",
    frame,
    stage: `Coin · ${chain === "evm" ? "EVM" : "Solana"}`,
    name: ticker,
    sub: scan.name && scan.name.replace(/^\$/, "") !== scan.symbol ? scan.name : null,
    cornerLabel: "MC",
    cornerValue: mcap ?? "not checked",
    cornerTone: "flat",
    grade: null,
    chain,
    art: squares
      ? { kind: "grid", squares, legend }
      : { kind: "state", text: "Holder book not on this scan." },
    typeLine: `Coin read · ${chain === "evm" ? "EVM" : "Solana"} · ${shortAddr(scan.mint)}`,
    attack: word,
    attackPixel: true,
    count: String(bad.length),
    countLabel: "ON RECORD",
    flavor: reason,
    stats: [
      {
        id: "coin.stat.top10",
        label: "Top 10",
        value: s ? pct1(s.top10_pct) : "not checked",
        tone: s && s.top10_pct > 60 ? "neg" : s ? "flat" : "dim",
      },
      {
        id: "coin.stat.related",
        label: "Related wallets",
        value: relatedPct == null ? "not checked" : relatedPct <= 0 ? "none" : pct1(relatedPct),
        tone: relatedPct != null && relatedPct > 0 ? "neg" : "dim",
      },
      {
        id: "coin.stat.insider",
        label: "Insider-shaped",
        value: !scan.holder_entry ? "not checked" : insiderPct == null || insiderPct <= 0 ? "none" : pct1(insiderPct),
        tone: insiderPct != null && insiderPct > 0 ? "flat" : "dim",
      },
    ],
    factsLabel: "PUMP SECURITY",
    facts: security,
    factsDim: safety.state === "unchecked",
    sources: `WHO HOLDS IT NOW · ${book ? `scanned ${agoLabel(scan.checked_at, nowMs)}` : "holder book not on this scan"} · TOKEN CHECK · ${safety.state === "unchecked" ? "not checked" : "read"}`,
    chips: [
      ...(relatedN > 0 ? [{ id: "coin.chip.related", text: `related wallets · ${relatedN}`, kind: "related" as const }] : []),
      ...(gmgn ? [{ id: "coin.chip.quote", text: cardVoice(gmgn), quote: true, kind: "quote" as const }] : []),
    ],
    organic: false,
    footer: readStamp(scan.checked_at),
    serial: serialOf(scan.mint),
    readAt: scan.checked_at,
    when,
  };
}
