import { SCORING } from "./scoring.config";
import type { BoardRow } from "./data";

/**
 * One wallet report → one board row, and rows → the two ranked boards. Shared by `npm run leaderboard`
 * (writes seed/leaderboard.json) and the site, which merges every live-scored lookup on top of that file
 * at render time: people using Karma move the board without waiting for a deploy.
 */

/** Grade ≥C. Below it, Karma is not willing to say "worth following". */
export const PASS_LINE = SCORING.trustGrades.C;

// Loose on purpose: validation files, stored live reports and the light board projection all fit.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyReport = { wallet: string; handle?: string | null; computed_at?: number | null; trust?: any; score?: any; behavior?: any };

export function rowFromReport(d: AnyReport): BoardRow {
  const t = d.trust;
  const s = d.score ?? {};
  return {
    handle: d.handle ?? null,
    wallet: d.wallet,
    karma: t?.karma ?? null,
    karma_low: t?.karma_low ?? null,
    karma_high: t?.karma_high ?? null,
    grade: t?.grade ?? null,
    title: t?.title ?? null,
    n: t?.n ?? 0,
    dumps: s.dumps ?? 0,
    rugs: s.rugs ?? 0,
    wins: s.wins ?? 0,
    dumpVsMarket: t?.dump_vs_market ?? null,
    rugVsMarket: t?.rug_vs_market ?? null,
    dumpRate: t?.dump_rate ?? null,
    rugRate: t?.rug_rate ?? null,
    twoXRate: t?.opportunity?.two_x_rate ?? null,
    confidence: t?.confidence ?? "low",
    floored: t?.grade_floored ?? false,
    // v3 has no UNPROVEN cliff: a wallet is either scored, or it has no public record at all.
    unproven: !t,
    verdict: t?.verdict ?? s.verdict ?? "",
    computed_at: d.computed_at ?? null,
    behavior: d.behavior?.klass ?? null,
    behaviorVerdict: d.behavior?.verdict ?? null,
    medianHoldMin: d.behavior?.median_hold_min ?? null,
    tradesPerDay: d.behavior?.trades_per_day ?? null,
    sniped: d.behavior?.sniped ?? null,
    sniperSampled: d.behavior?.sniper_sampled ?? null,
  };
}

export function splitBoard(rows: BoardRow[]): { highest: BoardRow[]; shame: BoardRow[]; unproven: BoardRow[] } {
  const scored = rows.filter((r) => r.karma !== null);
  return {
    highest: scored.filter((r) => r.karma! >= PASS_LINE).sort((a, b) => b.karma! - a.karma!),
    shame: scored.filter((r) => r.karma! < PASS_LINE).sort((a, b) => a.karma! - b.karma!),
    unproven: rows.filter((r) => r.karma === null),
  };
}

/**
 * Lay newer rows over a base board: a wallet re-scored live replaces its file row only when computed later,
 * and keeps the file's behaviour read (live reports don't carry one).
 */
export function mergeRows(base: BoardRow[], fresh: BoardRow[]): BoardRow[] {
  const byWallet = new Map(base.map((r) => [r.wallet, r]));
  for (const r of fresh) {
    const prev = byWallet.get(r.wallet);
    if (prev && (prev.computed_at ?? 0) >= (r.computed_at ?? 0)) continue;
    byWallet.set(r.wallet, prev ? {
      ...r,
      handle: r.handle ?? prev.handle,
      behavior: r.behavior ?? prev.behavior,
      behaviorVerdict: r.behaviorVerdict ?? prev.behaviorVerdict,
      medianHoldMin: r.medianHoldMin ?? prev.medianHoldMin,
      tradesPerDay: r.tradesPerDay ?? prev.tradesPerDay,
      sniped: r.sniped ?? prev.sniped,
      sniperSampled: r.sniperSampled ?? prev.sniperSampled,
    } : r);
  }
  return [...byWallet.values()];
}
