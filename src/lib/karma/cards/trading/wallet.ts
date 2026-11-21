import type { WalletReport } from "../../data";
import type { BehaviorRead } from "../../engine/fingerprint";
import { isTraderRecord } from "../../engine/rules";
import type { TradingModel } from "./types";
import { asSentence, cardVoice, pct1, readStamp, serialOf, shortAddr } from "./voice";

/**
 * Wallet trading card. 30-day profit is not a stored series, so that corner says
 * not checked. Graded reports use the trust block. Unscored wallets use the
 * behaviour fingerprint, which is not a grade.
 */

const LETTER: Record<string, string> = {
  S: "strong",
  A: "solid",
  B: "fair",
  C: "coinflip",
  D: "weak",
  F: "poor",
};

const CLASS_WORD: Record<string, string> = {
  sniper: "Buys at launch",
  "bot/scalper": "High-frequency trader",
  dumper: "Sells out in one go",
  "paper-hands": "Short holds",
  "bag-whale": "Holds through",
  "patient-trader": "Position trader",
  mixed: "Mixed trader",
  "no-data": "No trade sample",
};

function holdText(min: number | null): string {
  if (min == null || !Number.isFinite(min)) return "not checked";
  if (min < 90) return `${Math.max(1, Math.round(min))}m`;
  if (min < 60 * 36) return `${(min / 60).toFixed(1)}h`;
  return `${(min / 1440).toFixed(1)}d`;
}

function shell(wallet: string): Pick<TradingModel, "kind" | "frame" | "chain" | "grade" | "organic" | "serial" | "cornerTone" | "cornerLabel" | "cornerValue" | "name" | "sub"> {
  return {
    kind: "wallet",
    frame: "wallet",
    chain: "solana",
    grade: null,
    organic: false,
    serial: serialOf(wallet),
    cornerTone: "flat",
    cornerLabel: "PNL 30D",
    cornerValue: "not checked",
    name: shortAddr(wallet),
    sub: null,
  };
}

export function tradingWalletFromReport(report: WalletReport, relatedCount: number | null): TradingModel | null {
  const trust = report.trust;
  if (!trust) return null;
  const trader = isTraderRecord(report.tokens);
  const scored = report.score?.n_tokens ?? report.tokens.filter((t) => t.status === "scored").length;
  const pnl = report.score?.wallet_realized_pnl_sol;
  const win = trust.win_rate;
  const when = `${readStamp(report.computed_at)}. Graded report.`;
  const facts =
    pnl == null || !Number.isFinite(pnl)
      ? "not checked · this report has no scored profit sum"
      : `scored PnL ${pnl >= 0 ? "+" : ""}${pnl.toFixed(1)} SOL · not a 30-day series`;
  return {
    ...shell(report.wallet),
    stage: trader ? "Wallet · trader" : "Wallet · caller",
    art: { kind: "line", points: null, endLabel: "", empty: "No 30-day profit series on this report." },
    typeLine: trader ? "Wallet read · Solana · graded on their buys" : "Wallet read · Solana · graded on calls",
    attack: `${trust.grade} · ${LETTER[trust.grade] ?? "record"}`,
    attackPixel: false,
    count: String(scored),
    countLabel: "SCORED",
    flavor: asSentence(trust.verdict) || "The report has a letter and no sentence yet.",
    stats: [
      { id: "wallet.stat.trades", label: "Trades", value: String(scored), tone: "flat" },
      {
        id: "wallet.stat.win",
        label: "Win rate",
        value: win == null || !Number.isFinite(win) ? "not checked" : pct1(win * 100),
        tone: "flat",
      },
      { id: "wallet.stat.hold", label: "Avg hold", value: "not checked", tone: "dim" },
    ],
    factsLabel: "SCORED PNL",
    facts,
    factsDim: pnl == null,
    sources: `GRADED REPORT · ${trader ? "buys" : "calls"} · ${readStamp(report.computed_at).replace(" · karmawtf.app", "")}`,
    chips: relatedCount != null && relatedCount > 0 ? [{ id: "wallet.chip.related", text: `related wallets · ${relatedCount}`, kind: "related" }] : [],
    footer: readStamp(report.computed_at),
    when: `${when} Win rate is the shrunk share that cleared ${trader ? "the 1.5× copy bar" : "a 2× shot"}. Average hold is not on this report, and this page does not start a second chain walk to fetch it.`,
  };
}

export function tradingWalletFromBehavior(read: BehaviorRead, relatedCount: number | null, readAtSec: number): TradingModel {
  const unread = read.complete === false && read.n_trades === 0;
  const hours = Number.isFinite(read.window_hours) ? Math.max(1, Math.round(read.window_hours)) : null;
  const when = `${readStamp(readAtSec)}. Behaviour walk, not a grade.`;
  return {
    ...shell(read.wallet),
    frame: unread ? "partial" : "wallet",
    stage: "Wallet · trader",
    art: { kind: "line", points: null, endLabel: "", empty: unread ? "The trade walk did not finish." : "No 30-day profit series on this walk." },
    typeLine: "Wallet read · Solana · behaviour, not a grade",
    attack: unread ? "NOT SCANNED" : (CLASS_WORD[read.klass] ?? "Mixed trader"),
    attackPixel: unread,
    count: unread ? "—" : String(read.n_trades),
    countLabel: unread ? "NO WALK" : hours ? `TRADES · ${hours}H` : "TRADES",
    flavor: cardVoice(read.verdict),
    stats: [
      { id: "wallet.stat.trades", label: "Trades", value: unread ? "not checked" : String(read.n_trades), tone: unread ? "dim" : "flat" },
      { id: "wallet.stat.win", label: "Win rate", value: "not checked", tone: "dim" },
      { id: "wallet.stat.hold", label: "Avg hold", value: unread ? "not checked" : holdText(read.median_hold_min), tone: read.median_hold_min == null ? "dim" : "flat" },
    ],
    factsLabel: "IN THE SAMPLE",
    facts: unread
      ? "not checked · the trade walk stopped before it saw a trade"
      : `${read.distinct_mints} coins · sell ratio ${pct1(read.sell_ratio * 100)}`,
    factsDim: unread,
    sources: unread ? "HOW THEY TRADE · walk did not finish" : `HOW THEY TRADE · last ${hours ?? "?"}h`,
    chips: relatedCount != null && relatedCount > 0 ? [{ id: "wallet.chip.related", text: `related wallets · ${relatedCount}`, kind: "related" }] : [],
    footer: readStamp(readAtSec),
    when: `${when} ${unread ? "A walk that stops early is not a finding that the wallet is idle." : `Median hold is ${holdText(read.median_hold_min)}. Win rate is not part of this walk.`}`,
  };
}

export function tradingWalletLoading(wallet: string): TradingModel {
  return {
    ...shell(wallet),
    stage: "Wallet",
    art: { kind: "state", text: "Reading the last trades…" },
    typeLine: "Wallet read · still reading",
    attack: "READING",
    attackPixel: true,
    count: "…",
    countLabel: "TRADES",
    flavor: "The trade walk has not come back yet.",
    stats: [
      { id: "wallet.stat.trades", label: "Trades", value: "not checked", tone: "dim" },
      { id: "wallet.stat.win", label: "Win rate", value: "not checked", tone: "dim" },
      { id: "wallet.stat.hold", label: "Avg hold", value: "not checked", tone: "dim" },
    ],
    factsLabel: "IN THE SAMPLE",
    facts: "not checked · still reading",
    factsDim: true,
    sources: "HOW THEY TRADE · still reading",
    chips: [],
    footer: "read time not checked · karmawtf.app",
    when: "This card is still loading. Empty stats are not zeros.",
    loading: true,
  };
}
