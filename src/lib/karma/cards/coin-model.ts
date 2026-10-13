import { shortWallet } from "../grade-ui";
import { SCORING } from "../scoring.config";
import type { CoinHolder, CoinScan } from "../engine/coin";
import { evmVerdict, solanaChips, solanaVerdict, type Verdict } from "../engine/verdict";
import { tickCaption } from "./layout";
import type { CardAccent, CardCell, CardView } from "./model";

/**
 * Coin card. The hero is the existing verdict word (clean / caution / coordinated / danger).
 * There is no "signals flagged" count — the lines under the tape are the same chips the page already stamps.
 */

const VERDICT_WORD: Record<Verdict, string> = {
  clean: "NO RED FLAGS",
  caution: "CAUTION",
  coordinated: "COORDINATED",
  danger: "DANGER",
};

/**
 * Corner badge for a coin. The verdict word, nothing else.
 * MIXED and HEAVY are caller grades — they must not appear on a coin card.
 */
export const COIN_TIER: Record<Verdict, string> = {
  clean: "CLEAN",
  caution: "CAUTION",
  coordinated: "COORDINATED",
  danger: "DANGER",
};

function ageLabel(seconds: number | null): string | null {
  if (seconds == null) return null;
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))}m old`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h old`;
  return `${Math.round(seconds / 86400)}d old`;
}

/** "9 of 100" or "7.8 of 100". Keeps a tenth so the words match the fill. */
function of100(n: number): string {
  const shown = Math.round(n * 10) / 10;
  const text = Number.isInteger(shown) ? String(shown) : shown.toFixed(1);
  return `${text} of 100`;
}

function usd(n: number | null): string | null {
  if (n == null) return null;
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k`;
  return `$${Math.round(n)}`;
}

type HolderTone = "connected" | "insider" | "caller" | "none";

/** Biggest-first holder squares. One tone each, connected before insider before known caller. */
export function holderTone(h: CoinHolder, scan: CoinScan): HolderTone {
  const clustered = (scan.holder_clusters ?? []).some((c) => c.members.includes(h.wallet) || c.funder === h.wallet);
  if (clustered || h.bundle_id !== null) return "connected";
  const en = scan.holder_entry;
  if (en) {
    const e = en.entries.find((x) => x.wallet === h.wallet);
    const routed = en.routers.some((r) => r.members.includes(h.wallet));
    const sniper = !!e && e.after_launch_s !== null && e.after_launch_s <= SCORING.coin.entrySniperSeconds;
    if ((e && (sniper || e.fresh_at_entry)) || routed) return "insider";
  }
  if (h.kind === "kol") return "caller";
  return "none";
}

export function coinCard(scan: CoinScan): CardView | null {
  if (!scan.eligible || !scan.summary) return null;
  const s = scan.summary;
  const evm = scan.chain === "evm" && scan.market;
  const verdict: Verdict = evm ? evmVerdict(scan, s, scan.market!).verdict : solanaVerdict(scan, s).verdict;
  const accent: CardAccent = verdict === "clean" ? "good" : "warn";

  const chips = evm
    ? evmFlagLines(scan)
    : solanaChips(scan, s, solanaVerdict(scan, s)).map((c) => c.text);

  const holders = [...scan.holders].sort((a, b) => b.pct_supply - a.pct_supply);
  const shown = holders.slice(0, 40);
  const cells: CardCell[] = shown.map((h) => ({
    tone: holderTone(h, scan),
    title: `${h.handle ? `@${h.handle}` : shortWallet(h.wallet)} · ${h.pct_supply.toFixed(1)}%`,
  }));

  const en = scan.holder_entry;
  const insiderPct = en ? en.cohort_pct : null;
  const flagLine = SCORING.coin.entryCohortPct;
  const mcap = usd(scan.market?.mcap_usd ?? null);
  const age = ageLabel(scan.age_seconds);
  const score = [age, mcap, `${s.holder_count.toLocaleString()} holders`].filter(Boolean).join(" · ");

  const safety = scan.token_safety?.severity ?? null;

  return {
    kind: "coin",
    accent,
    tier: COIN_TIER[verdict],
    kicker: "COIN CHECK",
    hero: VERDICT_WORD[verdict],
    phrase: verdict === "clean" ? "NOTHING FLAGGED" : "EXISTING FLAGS",
    score,
    name: scan.symbol ? `$${scan.symbol}` : shortWallet(scan.mint),
    sub: [
      scan.name,
      shortWallet(scan.mint),
      `${s.holder_count.toLocaleString()} holders indexed`,
      safety ? `token safety: ${safety}` : null,
    ]
      .filter(Boolean)
      .join(" · "),
    cardLabel: "COIN CARD",
    frame: "FLAGS = SIGNALS, NOT A RUG CALL",
    tapeTitle: shown.length ? `HOLDER TAPE · TOP ${shown.length} · BIGGEST FIRST` : "HOLDER TAPE",
    tapeNote: holders.length > shown.length ? `showing the biggest ${shown.length} of ${holders.length}` : "one square per analyzed holder",
    cells,
    emptyTape: cells.length ? undefined : "No holder book on this scan.",
    legend: [
      { tone: "connected", label: "connected / bundled" },
      { tone: "insider", label: "insider-shaped" },
      { tone: "caller", label: "known caller" },
      { tone: "none", label: "no record" },
    ],
    bars: [
      {
        label: "TOP 10 HOLD",
        countLabel: of100(s.top10_pct),
        fill: Math.max(0, Math.min(1, s.top10_pct / 100)),
        tick: 0.6,
        tickLabel: tickCaption("60%", "caution"),
      },
      insiderPct == null
        ? {
            label: "INSIDER-SHAPED",
            countLabel: "not read",
            fill: 0,
            tick: flagLine / 100,
            tickLabel: tickCaption(`${flagLine}%`, "flag"),
            note: "entry lens did not run",
          }
        : {
            label: "INSIDER-SHAPED",
            countLabel: of100(insiderPct),
            fill: Math.max(0, Math.min(1, insiderPct / 100)),
            tick: flagLine / 100,
            tickLabel: tickCaption(`${flagLine}%`, "flag"),
          },
    ],
    lines: chips.slice(0, 6),
    quote: s.readout?.[0] ?? s.verdict,
  };
}

function evmFlagLines(scan: CoinScan): string[] {
  const market = scan.market!;
  const s = scan.summary!;
  const { dev, bag, flagged, dd, thin, roundTrip } = evmVerdict(scan, s, market);
  const lines: string[] = [];
  if (flagged) lines.push(`pump security: ${market.security_verdict}`);
  if (bag && dev) lines.push(`dev holds ${dev.holds_pct.toFixed(1)}%`);
  if (roundTrip && dd != null) lines.push(`down ${Math.round(dd * 100)}% from ATH`);
  if (thin) lines.push(`liquidity ${usd(market.liquidity_usd) ?? "thin"}`);
  if (s.holder_count > 0) lines.push(`top 10 hold ${s.top10_pct.toFixed(0)}%`);
  lines.push(`${market.chain_label} · ${(market.protocol ?? "AMM").replace(/_/g, " ")}`);
  return lines;
}
