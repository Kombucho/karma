import { GRADE_STYLE, shortWallet, tokenOutcome } from "../grade-ui";
import { DEV_PRIORS, GRADE_TITLES, SCORING, TRUST_PRIORS } from "../scoring.config";
import type { Grade } from "../types";
import type { TokenReceipt, Trust } from "../data";
import { tickCaption } from "./layout";

/**
 * The v2 card, as data. The page, the SVG share route and the OG image all render this same object,
 * so a grade, a count and a label cannot drift between them. Nothing in here is example data:
 * every number is taken from a trust block, a dev report, or a stored coin scan.
 *
 * Tier tags are neutral on purpose. "CURSED" is not a grade we ship.
 */

export type CardAccent = "good" | "warn";

export interface CardCell {
  /** Colour key. See V2Card / cardSvg. */
  tone: string;
  /** Short text drawn on a wide cell, e.g. a bundle percent. */
  label?: string;
  /** Second line under a wide cell, e.g. the ticker. */
  caption?: string;
  title?: string;
}

export interface CardBar {
  label: string;
  /** Already formatted, e.g. "0 of 23". */
  countLabel: string;
  /** Fill, 0–1. */
  fill: number;
  /** White tick position, 0–1. Null when this bar has no norm line. */
  tick: number | null;
  tickLabel: string;
  note?: string;
}

export interface CardView {
  kind: "caller" | "dev" | "coin";
  accent: CardAccent;
  tier: string;
  kicker: string;
  hero: string;
  phrase: string;
  score: string;
  name: string;
  sub: string;
  cardLabel: string;
  frame: string;
  tapeTitle: string;
  tapeNote: string;
  cells: CardCell[];
  /** Shown instead of a grid when there is nothing real to draw. */
  emptyTape?: string;
  legend: { tone: string; label: string }[];
  bars: CardBar[];
  lines: string[];
  quote: string;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const pct0 = (x: number) => `${Math.round(x * 100)}%`;

/** A rate that rounds to 0% but is not zero reads as "<1%", so "1 of 350" is not "0% of launches". */
function rateLabel(rate: number): string {
  const pct = rate * 100;
  if (pct > 0 && pct < 0.5) return "<1%";
  return pct0(rate);
}

/**
 * Neutral tier for a caller grade. Never "CURSED".
 * These words belong to caller cards only. Coin verdicts and dev states have their own labels.
 */
export const CALLER_TIER: Record<Grade, string> = {
  S: "TOP TIER",
  A: "STRONG",
  B: "FAIR",
  C: "MIXED",
  D: "HEAVY",
  F: "HEAVY",
};

/** Dev-card corner labels. None of these are caller grades or coin verdicts. */
export const DEV_TIERS = {
  platform: "PLATFORM",
  repeat: "REPEAT LAUNCHES",
  first: "FIRST LAUNCH",
  ships: "SHIPS",
  mixed: "MIXED SHIPPER",
  /** Pump returned no launch list. Not a shipping grade. */
  noList: "NO LAUNCH LIST",
} as const;

export type CallerTone = "dump" | "rug" | "win" | "flat";

/** One display outcome per scored call. Dump wins over rug, matching tokenOutcome. */
export function callerTone(t: Pick<TokenReceipt, "label" | "dumped" | "rugged" | "held_through_rug" | "max_drop_from_peak_24h">): CallerTone {
  const word = tokenOutcome(t).word;
  if (word === "Dump") return "dump";
  if (word.startsWith("Rug")) return "rug";
  if (word === "2× shot") return "win";
  return "flat";
}

const TONE_ORDER: CallerTone[] = ["dump", "rug", "win", "flat"];

/**
 * Grouped by outcome. Caller history has no canonical per-call order we are willing to draw,
 * so the tape never pretends to be chronological.
 */
export function callerTape(tokens: TokenReceipt[]): CallerTone[] {
  const counts: Record<CallerTone, number> = { dump: 0, rug: 0, win: 0, flat: 0 };
  for (const t of tokens) {
    if (t.status !== "scored") continue;
    counts[callerTone(t)]++;
  }
  const cells: CallerTone[] = [];
  for (const tone of TONE_ORDER) for (let i = 0; i < counts[tone]; i++) cells.push(tone);
  return cells;
}

function callerPhrase(t: Trust): string {
  if (t.dump_vs_market < 1 && t.rug_vs_market < 1) return "CLEANER THAN TRENCH";
  if (t.grade_floored || t.dump_vs_market >= SCORING.integrityFloor.dumpVsMarket) return "SELLS INTO BUYERS";
  return GRADE_STYLE[t.grade].title.toUpperCase();
}

/** What the graded rows actually are. Apes and Fomo calls are still a caller card; the words change. */
export type CallerBasis = "calls" | "apes" | "fomo";

export function callerBasis(report: { kind?: string | null; venue?: string | null } | null | undefined): CallerBasis {
  if (report?.kind === "apes" && report.venue === "fomo") return "fomo";
  if (report?.kind === "apes") return "apes";
  return "calls";
}

const BASIS_UNIT: Record<CallerBasis, string> = {
  calls: "calls",
  apes: "apes",
  fomo: "Fomo calls",
};

export function callerCard(input: { handle: string | null; wallet: string; trust: Trust; tokens: TokenReceipt[]; basis?: CallerBasis }): CardView {
  const t = input.trust;
  const tape = callerTape(input.tokens);
  const n = t.n;
  const dumps = Math.round(t.dump_rate_observed * n);
  const rugs = Math.round(t.rug_rate_observed * n);
  const wins = Math.round(t.opportunity.two_x_rate * n);
  const grade = t.grade;
  const basis = input.basis ?? "calls";
  const unit = BASIS_UNIT[basis];
  const lines = [
    `${GRADE_TITLES[grade]} · ${t.confidence} confidence · range ${t.karma_low}–${t.karma_high}`,
  ];
  if (t.grade_floored) {
    lines.push(`Grade capped at ${grade}: they sell into their own buyers above the trench rate. The formula alone would have graded them higher.`);
  }
  const quote = basis === "calls" ? t.verdict : t.verdict.replace(/\bcalls\b/g, unit);
  return {
    kind: "caller",
    accent: grade === "S" || grade === "A" ? "good" : "warn",
    tier: CALLER_TIER[grade],
    kicker: "KARMA",
    hero: grade,
    phrase: callerPhrase(t),
    score: `${t.karma}/100`,
    name: input.handle ? `@${input.handle}` : basis === "fomo" ? "Fomo wallet" : shortWallet(input.wallet),
    sub: `${basis === "fomo" ? "fomo" : basis === "apes" ? "apes" : "caller"} · ${shortWallet(input.wallet)} · ${n} graded ${unit} · range ${t.karma_low}–${t.karma_high}`,
    cardLabel: "CALLER CARD",
    frame: "GRADE = SIGNAL, NOT A VERDICT",
    tapeTitle: `CALL TAPE · ${tape.length} ${unit.toUpperCase()}`,
    tapeNote: "GROUPED BY OUTCOME · NO PER-CALL ORDER",
    cells: tape.map((tone) => ({ tone })),
    legend: [
      { tone: "dump", label: "sold into buyers" },
      { tone: "rug", label: "rugged" },
      { tone: "win", label: "hit 2×" },
      { tone: "flat", label: "held / flat" },
    ],
    bars: [
      {
        label: "SOLD INTO BUYERS",
        countLabel: `${dumps} of ${n}`,
        fill: n ? dumps / n : 0,
        tick: TRUST_PRIORS.dump.p,
        tickLabel: tickCaption(pct0(TRUST_PRIORS.dump.p), "trench"),
      },
      {
        label: "CALLS THAT RUGGED",
        countLabel: `${rugs} of ${n}`,
        fill: n ? rugs / n : 0,
        tick: TRUST_PRIORS.rug.p,
        tickLabel: tickCaption(pct0(TRUST_PRIORS.rug.p), "trench"),
      },
      {
        label: "HIT 2× IN 24H",
        countLabel: `${wins} of ${n}`,
        fill: n ? wins / n : 0,
        tick: null,
        tickLabel: "",
        note: `shown, not scored · ${t.confidence} confidence · range ${t.karma_low}–${t.karma_high}`,
      },
    ],
    lines,
    quote,
  };
}

/**
 * A wallet that migrates nearly everything, at volume, reads as a launchpad or platform deployer.
 * 70 launches / 69 migrated is the shape. A short perfect record is not: twenty launches is the floor.
 * The rate is not a personal shipping grade.
 */
export function isPlatformDeployer(launches: number, migrated: number): boolean {
  if (launches < 20) return false;
  return migrated / launches >= 0.85;
}

export function migratedLead(migrated: number, launches: number, capped = false): string {
  return `${migrated} of ${launches}${capped ? "+" : ""} migrated`;
}

export interface DevBundleCell {
  mint: string;
  symbol: string | null;
  /** Null when this mint has no stored coin scan. Never a guessed zero. */
  pct_bundled: number | null;
}

export interface DevCardInput {
  wallet: string;
  launches: number | null;
  capped: boolean;
  graduated: number | null;
  alive: number | null;
  /** This coin only. Null on a wallet page. */
  holdsPct: number | null;
  ageLabel: string | null;
  trust?: {
    grade: Grade;
    title: string;
    karma: number;
    verdict: string;
    confidence: string;
    floored?: boolean;
    dump_vs_market: number;
  } | null;
  dumps?: number | null;
  bought?: number | null;
  history: DevBundleCell[];
  historyNote: string;
}

function bundleTone(pct: number | null): string {
  if (pct == null) return "unknown";
  if (pct <= 0) return "flat";
  if (pct < 5) return "insider";
  return "bundle";
}

export function devCard(input: DevCardInput): CardView {
  const launches = input.launches;
  const migrated = input.graduated ?? 0;
  const platform = launches != null && launches > 0 && isPlatformDeployer(launches, migrated);
  const serial = launches != null && launches >= 3 && migrated === 0 && !platform;
  const rate = launches ? migrated / launches : 0;

  const cells: CardCell[] = input.history.map((row) => ({
    tone: bundleTone(row.pct_bundled),
    label: row.pct_bundled == null ? "—" : `${row.pct_bundled >= 10 ? Math.round(row.pct_bundled) : row.pct_bundled.toFixed(1)}%`,
    caption: row.symbol ? `$${row.symbol}` : shortWallet(row.mint),
    title: row.pct_bundled == null ? `${row.mint}: no stored bundle scan` : `${row.mint}: ${row.pct_bundled.toFixed(1)}% bundled`,
  }));

  const bars: CardBar[] = [];
  if (launches != null && launches > 0) {
    bars.push({
      label: "MIGRATED",
      countLabel: migratedLead(migrated, launches, input.capped),
      fill: clamp01(rate),
      tick: DEV_PRIORS.graduation.p,
      tickLabel: tickCaption(pct0(DEV_PRIORS.graduation.p), "dev norm"),
      note: "shown, not scored",
    });
  }
  if (input.alive != null && launches) {
    bars.push({
      label: "STILL TRADING",
      countLabel: `${input.alive} of ${launches}${input.capped ? "+" : ""}`,
      fill: clamp01(input.alive / launches),
      tick: null,
      tickLabel: "",
      note: "coins still carrying a market cap · not a grade",
    });
  }
  if (input.dumps != null && input.bought != null && input.bought > 0 && input.trust) {
    bars.push({
      label: "DUMPS ON BUYERS",
      countLabel: `${input.dumps} of ${input.bought}`,
      fill: clamp01(input.dumps / input.bought),
      tick: DEV_PRIORS.dump.p,
      tickLabel: tickCaption(pct0(DEV_PRIORS.dump.p), "dev norm"),
    });
  }
  if (input.holdsPct != null) {
    bars.push({
      label: "DEV BAG IN THIS COIN",
      countLabel: `${input.holdsPct.toFixed(1)} of 100`,
      fill: clamp01(input.holdsPct / 100),
      tick: 0.05,
      tickLabel: tickCaption("5%", "dev-bag flag"),
    });
  }

  const lines: string[] = [];
  if (platform) {
    lines.push("This wallet migrates almost everything it deploys. That volume fits a launchpad or platform deployer, so Karma does not read it as one person's shipping record.");
  } else if (input.trust) {
    lines.push(`Dev grade ${input.trust.grade} · ${input.trust.title} · ${input.trust.karma}/100 · ${input.trust.confidence} confidence. A signal about launches, not an accusation.`);
    if (input.trust.floored) lines.push("Grade capped: they sell into buyers above the dev norm.");
  }
  if (input.ageLabel) lines.push(input.ageLabel);

  const tier =
    launches == null
      ? DEV_TIERS.noList
      : platform
        ? DEV_TIERS.platform
        : serial
          ? DEV_TIERS.repeat
          : launches <= 1
            ? DEV_TIERS.first
            : rate >= 0.5
              ? DEV_TIERS.ships
              : DEV_TIERS.mixed;
  const phrase = launches == null ? (input.holdsPct != null ? "OF THIS COIN" : "NOTHING TO GRADE") : "MIGRATED";
  // The phrase already says MIGRATED, so the hero is the count. "23 of 23 migrated" / "MIGRATED" stuttered.
  const hero =
    launches == null
      ? input.holdsPct != null
        ? `${input.holdsPct.toFixed(1)}%`
        : "—"
      : `${migrated} of ${launches}${input.capped ? "+" : ""}`;
  const accent: CardAccent = !platform && !serial && rate >= 0.5 ? "good" : "warn";

  return {
    kind: "dev",
    accent,
    tier,
    kicker: "DEV KARMA",
    hero,
    phrase,
    score: launches != null && launches > 0 ? `${rateLabel(rate)} of launches` : input.holdsPct != null ? "holds this coin" : "",
    name: shortWallet(input.wallet),
    sub: [input.ageLabel, platform ? "launchpad-like deployer" : null].filter(Boolean).join(" · ") || "dev record",
    cardLabel: "DEV CARD",
    frame: "HISTORY = SIGNAL, NOT AN ACCUSATION",
    tapeTitle: cells.length ? `BUNDLE HISTORY · LAST ${cells.length} LAUNCHES` : "BUNDLE HISTORY",
    tapeNote: cells.length ? "NEWEST FIRST · % OF SUPPLY IN SYBIL BUNDLES" : "",
    cells,
    emptyTape: cells.length ? undefined : input.historyNote,
    legend: [
      { tone: "bundle", label: "≥5% bundled" },
      { tone: "insider", label: "bundled, under 5%" },
      { tone: "flat", label: "none in the scan" },
      { tone: "unknown", label: "not scanned" },
    ],
    bars,
    lines: cells.length ? [input.historyNote, ...lines] : lines,
    quote: platform
      ? `${migratedLead(migrated, launches ?? 0, input.capped)}. Read as a platform pattern, not a personal grade.`
      : input.trust?.verdict ??
        (launches != null
          ? `Launched ${launches}${input.capped ? "+" : ""} ${launches === 1 && !input.capped ? "coin" : "coins"}, ${migratedLead(migrated, launches, input.capped)}.`
          : input.historyNote),
  };
}
