import { DEV_PRIORS } from "../../scoring.config";
import type { Grade } from "../../types";
import type { BarModel, TradingModel } from "./types";
import { agoLabel, asSentence, readStamp, serialOf, shortAddr } from "./voice";

/**
 * Dev trading card from a dev report, or from the coin page's seed while that
 * report is still loading. Bars use stored all-time caps. Missing numbers say
 * not checked.
 */

const LETTER: Record<string, string> = {
  S: "strong",
  A: "solid",
  B: "fair",
  C: "coinflip",
  D: "weak",
  F: "poor",
};

export interface DevLaunchBar {
  symbol: string | null;
  ath_usd: number | null;
  created: number;
  drew_buyers: boolean | null;
  settled: boolean;
}

export interface DevTradingInput {
  wallet: string;
  computedAt: number | null;
  launches: number | null;
  capped: boolean;
  read: number | null;
  settled: number | null;
  drew: number | null;
  dumps: number | null;
  bought: number | null;
  grade: Grade | null;
  verdict: string | null;
  standing: string | null;
  dumpVsMarket: number | null;
  alive: number | null;
  recent: DevLaunchBar[];
  loading?: boolean;
}

function barsOf(recent: DevLaunchBar[]): { bars: BarModel[]; empty: string | null } {
  const rows = [...recent].reverse();
  if (!rows.length) return { bars: [], empty: "Launch peaks are not on this read yet." };
  const aths = rows.map((r) => (r.ath_usd != null && r.ath_usd > 0 ? r.ath_usd : null));
  const max = Math.max(...aths.filter((n): n is number => n != null), DEV_PRIORS.drewBuyersAth);
  const bars: BarModel[] = rows.map((r) => ({
    h: r.ath_usd != null && r.ath_usd > 0 ? Math.max(0.04, Math.min(1, r.ath_usd / max)) : null,
    ran: r.settled ? r.drew_buyers : null,
    label: r.symbol ? `$${r.symbol.replace(/^\$/, "")}` : "launch",
  }));
  return { bars, empty: null };
}

export function tradingDevFromInput(input: DevTradingInput, nowMs = Date.now()): TradingModel {
  const { bars, empty } = barsOf(input.recent);
  const ran = input.drew;
  const died = input.settled != null && input.drew != null ? input.settled - input.drew : null;
  const launches = input.launches == null ? "not checked" : `${input.launches}${input.capped ? "+" : ""}`;
  const drewSlot = input.drew != null && input.settled != null ? `${input.drew}/${input.settled}` : "not checked";
  const sold =
    input.dumps != null && input.bought != null ? `${input.dumps}/${input.bought}` : "not checked";
  const newest = input.recent[0]?.created ?? null;
  const last = newest ? agoLabel(newest, nowMs) : "not checked";
  const headline = input.grade
    ? `${LETTER[input.grade] ?? "record"} · launch record`
    : input.standing
      ? "No letter · launch record"
      : input.loading
        ? "Reading the record"
        : "Launch record";
  const flavor = input.verdict
    ? asSentence(input.verdict)
    : input.standing
      ? asSentence(input.standing)
      : input.loading
        ? "The dev report has not come back yet."
        : "No letter on this read yet.";
  const chips = [];
  if (input.alive != null) chips.push({ id: "dev.chip", text: `${input.alive} still trading` });
  if (input.dumpVsMarket != null && Number.isFinite(input.dumpVsMarket)) {
    chips.push({ id: "dev.chip", text: `${input.dumpVsMarket.toFixed(1)}× the usual dump rate` });
  }
  const oldest = input.recent.length ? agoLabel([...input.recent].sort((a, b) => a.created - b.created)[0]?.created ?? null, nowMs) : null;

  return {
    kind: "dev",
    frame: "dev",
    stage: "Dev · launcher",
    name: shortAddr(input.wallet),
    sub: null,
    cornerLabel: "GRADE",
    cornerValue: input.grade ?? "—",
    cornerTone: "flat",
    grade: input.grade,
    chain: "solana",
    art: {
      kind: "bars",
      bars,
      thresholdLabel: "$10k · drew buyers",
      left: oldest ? oldest : "oldest",
      right: newest ? `latest · ${last}` : "latest",
      empty,
    },
    typeLine: input.loading ? "Dev read · still reading" : "Dev read · Solana · launches on pump.fun",
    attack: headline,
    attackPixel: false,
    count: drewSlot,
    countLabel: "DREW BUYERS",
    flavor,
    stats: [
      { id: "dev.stat.launches", label: "Launches", value: launches, tone: "flat" },
      { id: "dev.stat.ran", label: "Ran", value: ran == null ? "not checked" : String(ran), tone: "flat" },
      { id: "dev.stat.died", label: "Died", value: died == null ? "not checked" : String(died), tone: died != null && died > 0 ? "neg" : "dim" },
    ],
    factsLabel: "SOLD INTO",
    facts: `${sold} · LAST LAUNCH ${last}`,
    factsDim: sold === "not checked",
    sources: input.computedAt
      ? `THE DEV'S RECORD · ${input.read != null ? `${input.read} read` : "stored report"} · ${readStamp(input.computedAt).replace(" · karmawtf.app", "")}`
      : "THE DEV'S RECORD · not checked yet",
    chips,
    organic: false,
    footer: readStamp(input.computedAt),
    serial: serialOf(input.wallet),
    readAt: input.computedAt,
    when: input.computedAt
      ? `${readStamp(input.computedAt)}. Drew buyers means a settled launch whose stored ATH reached $${DEV_PRIORS.drewBuyersAth.toLocaleString()}, or the launcher sold out at a profit.`
      : "The dev report has not loaded. A dash is not a grade and a blank is not zero.",
    loading: input.loading,
  };
}
