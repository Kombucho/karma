import { peekCoinBuyers } from "./coin-buyers";
import { getStoredScan } from "./db";
import { getStoredDev } from "./dev-karma";
import type { CoinScan } from "./engine/coin";
import { holdersNow } from "./holders-now";
import { peekLaunchCheck } from "./sources/launch-check";
import { pumpFunCoinRecord } from "./sources/pumpfun";
import { HOLDERS_NOT_SCANNED } from "./read-copy";
import { serverCache } from "./registry";
import { settleVerdict, type BuyerFacts, type Read } from "./verdict-settle";
import {
  buildShareSheet,
  launchChip,
  shareInsiderLines,
  type ShareSheetModel,
  type ShareTheme,
} from "./cards/trading/share";

/**
 * The PNG reads what the share page already stored or cached.
 * It does not start a holder scan, a launch walk, or a dev score.
 */

export async function assembleShareSheet(mint: string, theme: ShareTheme = "dark", nowMs = Date.now()): Promise<ShareSheetModel> {
  const stored = await getStoredScan<CoinScan>(mint).catch(() => null);
  // The share page's scan, if this process already ran it. Never starts another one.
  const cached = await serverCache.get<CoinScan>(`coinscan:${mint}`).catch(() => undefined);
  const scan = cached ?? stored?.scan ?? null;
  const pump = scan?.symbol ? null : await pumpFunCoinRecord(mint, serverCache).catch(() => null);
  const launchCheck = await peekLaunchCheck(mint, serverCache).catch(() => null);
  const buyers = await peekCoinBuyers(mint, serverCache).catch(() => null);

  const devWallet = launchCheck?.creation?.fee_payer ?? null;
  const storedDev = devWallet ? await getStoredDev(devWallet).catch(() => null) : null;

  const dev: Read<{ is_dev: boolean | null; launches?: number; trust?: { grade: string; verdict: string } | null; standing?: { kind: string; text: string } | null } | "skip"> =
    !launchCheck || !devWallet
      ? { state: "ok", value: "skip" }
      : !storedDev
        ? { state: "failed", reason: "not stored yet" }
        : "not_a_dev" in storedDev
          ? { state: "ok", value: { is_dev: false } }
          : { state: "ok", value: { is_dev: true, launches: storedDev.launches, trust: storedDev.trust, standing: storedDev.standing } };

  const launch: Read<{ creation?: { block_time: number } | null; score?: { points: number; rows: { label: string; fired: boolean }[] }; others_pct?: number; slot_buyers?: { is_dev: boolean; pct: number; exited_in_s: number | null }[]; crew?: Array<{ mint: string; shared: string[] }> }> =
    launchCheck
      ? { state: "ok", value: launchCheck }
      : { state: "failed", reason: "not stored yet" };

  const callers: Read<BuyerFacts[]> = buyers
    ? { state: "ok", value: buyers.buyers.map((b) => ({ verdict: b.verdict })) }
    : { state: "failed", reason: "not stored yet" };

  let holderValue: { bad_pct?: number; good_pct?: number; bad?: Array<{ wallet: string; pct: number; tags: string[]; handle: string | null }> } | null = null;
  let holderFail = HOLDERS_NOT_SCANNED;
  if (scan?.eligible && scan.holders?.length) {
    const hn = await holdersNow(mint, scan.holders, scan.checked_at).catch(() => null);
    if (hn) {
      holderValue = {
        bad_pct: hn.bad_pct,
        good_pct: hn.good_pct,
        bad: hn.rows.filter((r) => r.verdict === "bad").map((r) => ({ wallet: r.wallet, pct: r.pct, tags: r.tags, handle: r.handle })),
      };
    } else holderFail = "couldn't read holders";
  }
  const holders: Read<NonNullable<typeof holderValue>> = holderValue
    ? { state: "ok", value: holderValue }
    : { state: "failed", reason: holderFail };

  const verdict = settleVerdict({ dev, launch, callers, holders }, { walletsOnly: true });
  const readAt = scan?.checked_at ?? launchCheck?.checked_at ?? Math.floor(nowMs / 1000);

  const launchSection = launchCheck
    ? {
        status: "ready" as const,
        lines: [
          launchCheck.creation_kind === "first_pool" ? "Read from the coin's first pool (the launch itself couldn't be traced)" : launchCheck.launchpad ? `Launched on ${launchCheck.launchpad}` : "",
          ...(launchCheck.lines ?? []),
        ].filter(Boolean),
        chips: launchCheck.slot_buyers.length > 1 ? launchCheck.slot_buyers.slice(0, 8).map(launchChip) : [],
      }
    : { status: "not-read" as const, why: "no stored launch read" };

  const fromScan = shareInsiderLines(scan);
  const insiderSection = !scan
    ? { status: "not-read" as const, why: "holders not scanned yet" }
    : {
        status: "ready" as const,
        lines: [...fromScan.lines, ...(fromScan.note ? [fromScan.note] : [])],
      };

  return buildShareSheet({
    mint,
    symbol: scan?.symbol ?? launchCheck?.metadata?.symbol ?? pump?.symbol ?? null,
    name: scan?.name ?? pump?.name ?? null,
    logo: scan?.logo_url ?? pump?.image ?? null,
    verdict,
    launch: launchSection,
    insiders: insiderSection,
    readAt,
    theme,
  });
}
