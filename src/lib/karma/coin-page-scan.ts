import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { SESSION_COOKIE, botSubject, clientIp, resolveAccess, takeCoin, type Access } from "./access";
import { rememberCheck } from "./checks";
import { finishNow, prewarmNow } from "./coin-now";
import { getStoredScan, putStoredScan } from "./db";
import type { CoinScan } from "./engine/coin";
import { scanCoinLive } from "./engine/coin-live";
import { recordScanRun } from "./history";
import { recordSnapshot } from "./holders-now";
import { excludedFunders, serverCache, serverRpc, walletRegistry } from "./registry";
import { SCORING } from "./scoring.config";
import { withPaidGecko } from "./sources/geckoterminal";
import { allow } from "./throttle";

const SCAN_TTL = 300;

// Serve a persisted scan up to this old before paying for a fresh RPC sweep. The daily cron and
// every visitor keep the store fresh, so a coin anyone's looked at recently loads instantly.
const DB_FRESH_SECONDS = 1800;

/** The scan the coin page and the share page share. A fresh sweep counts against the daily limit. */
export async function getScan(mint: string): Promise<CoinScan | { blocked: Access } | { busy: true }> {
  const [c, h] = await Promise.all([cookies(), headers()]);
  // Crawlers and agents get a small allowance of their own, counted by family (20 Oct: ~960 crawler scans a day).
  const access = await resolveAccess(c.get(SESSION_COOKIE)?.value, clientIp(h), botSubject(h.get("user-agent") ?? "", clientIp(h)));

  // A scan under 30 minutes old is served as is, to anyone. Past that Karma rescans; once today's fresh scans are used,
  // the older scan is still served.
  const key = `coinscan:${mint}`;
  let cached = await serverCache.get<CoinScan>(key);
  let older: CoinScan | null = null;
  if (!cached) {
    const stored = await getStoredScan<CoinScan>(mint);
    if (stored && !stored.scan.partial) {
      if (stored.ageSeconds < DB_FRESH_SECONDS) {
        cached = stored.scan;
        await serverCache.set(key, cached, SCAN_TTL);
      } else older = stored.scan;
    }
  }
  if (cached) {
    after(() => rememberCheck(access.wallet, cached)); // the profile's history, after the response
    return cached;
  }

  // A fresh sweep spends RPC, so it counts against the daily limit.
  // The same cap as the API: this is the other door to a fresh scan.
  if (!allow("coin", { headers: h }, 10, 12)) return older ?? { busy: true };
  const ticket = await takeCoin(access, mint);
  if (!ticket) return older ?? { blocked: access };
  // The page's "now" read starts with the scan (same GeckoTerminal scope) and is stored once the scan is in.
  let warm: Promise<unknown> = Promise.resolve();
  const scan = await (access.owner ? withPaidGecko : (f: () => Promise<CoinScan>) => f())(() => {
    warm = prewarmNow(mint, serverCache);
    return scanCoinLive(serverRpc, mint, SCORING, Math.floor(Date.now() / 1000), serverCache, walletRegistry(), excludedFunders());
  }).catch(async (e) => {
    await ticket.refund();
    throw e;
  });
  after(() => rememberCheck(access.wallet, scan)); // the profile's history, after the response
  await serverCache.set(key, scan, SCAN_TTL);
  await putStoredScan(mint, scan, scan.eligible); // accumulate; awaited so serverless doesn't cut the write
  await recordScanRun(scan, "page"); // append-only wallet history
  after(() => finishNow(mint, scan, serverCache, warm));
  // Dated top-holder snapshot: the next look can say who arrived, who left, who's adding and who's selling.
  if (scan.eligible)
    await recordSnapshot(mint, scan.holders, scan.checked_at, {
      n: scan.summary?.holder_count ?? null,
      launch_t: scan.age_seconds != null ? scan.checked_at - scan.age_seconds : null,
    }).catch(() => undefined);
  return scan;
}
