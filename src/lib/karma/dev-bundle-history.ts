import type { KV } from "./cache";
import { putStoredScan, getStoredScan } from "./db";
import type { CoinScan } from "./engine/coin";
import { SCORING } from "./scoring.config";
import { pumpFunRecentLaunches } from "./sources/pumpfun";
import type { DevBundleCell } from "./cards/model";

/**
 * Bundle history for a dev's last 10 launches.
 *
 * Each percent is `summary.pct_bundled` from the existing coin scan (scan.bundles) — the share of
 * supply sitting in sybil bundles. We read a stored scan first. A fresh scan of a missing mint is
 * optional, capped at one per call and one in flight, because a cold scan is a minute of RPC.
 * A missing percent stays null. The card draws a blank, not a zero.
 */

export interface BundleHistory {
  rows: DevBundleCell[];
  note: string;
}

let inflight = 0;

async function storedPct(mint: string, cache: KV): Promise<number | null> {
  const hot = await cache.get<CoinScan>(`coinscan:${mint}`);
  if (hot && !hot.partial && hot.summary) return hot.summary.pct_bundled;
  const stored = await getStoredScan<CoinScan>(mint);
  if (stored && !stored.scan.partial && stored.scan.summary) return stored.scan.summary.pct_bundled;
  return null;
}

function noteFor(rows: DevBundleCell[], launchesKnown: boolean): string {
  if (!launchesKnown) return "Pump.fun didn't return a launch list, so there is no bundle history to show.";
  if (!rows.length) return "No recent launches on the list.";
  const missing = rows.filter((r) => r.pct_bundled == null).length;
  if (missing === rows.length) {
    return "No stored bundle read for these launches. Each percent is the sybil-bundle share from a coin scan. A blank square means that coin has not been scanned yet — it is not zero.";
  }
  if (missing > 0) {
    return `${missing} of ${rows.length} launches have no stored scan yet. A number is that coin's scanned bundle share of supply. A blank is not zero.`;
  }
  return "Each number is that launch's scanned bundle share of supply (pct_bundled), newest first.";
}

export async function devBundleHistory(
  wallet: string,
  cache: KV,
  opts?: { maxFresh?: number },
): Promise<BundleHistory> {
  const launches = await pumpFunRecentLaunches(wallet, cache, 10);
  if (!launches) return { rows: [], note: noteFor([], false) };

  const rows: DevBundleCell[] = [];
  for (const launch of launches) {
    rows.push({ mint: launch.mint, symbol: launch.symbol, pct_bundled: await storedPct(launch.mint, cache) });
  }

  const maxFresh = Math.max(0, Math.min(1, opts?.maxFresh ?? 0));
  const missing = rows.find((r) => r.pct_bundled == null);
  if (maxFresh > 0 && missing && inflight < 1) {
    inflight++;
    try {
      const { scanCoin } = await import("./engine/coin");
      const { excludedFunders, serverRpc, walletRegistry } = await import("./registry");
      const scan = await scanCoin(serverRpc, missing.mint, SCORING, Math.floor(Date.now() / 1000), cache, walletRegistry(), excludedFunders());
      await cache.set(`coinscan:${missing.mint}`, scan, 300);
      await putStoredScan(missing.mint, scan, scan.eligible);
      missing.pct_bundled = scan.summary && !scan.partial ? scan.summary.pct_bundled : null;
    } catch {
      // leave the square blank
    } finally {
      inflight--;
    }
  }

  return { rows, note: noteFor(rows, true) };
}
