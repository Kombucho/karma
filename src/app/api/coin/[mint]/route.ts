import type { CoinScan } from "@/lib/karma/engine/coin";
import { withPaidGecko } from "@/lib/karma/sources/geckoterminal";
import { scanCoinLive } from "@/lib/karma/engine/coin-live";
import { isPlatformDeployer, migratedLead } from "@/lib/karma/cards/model";
import { launchBase } from "@/lib/karma/engine/rules";
import { devBundleHistory } from "@/lib/karma/dev-bundle-history";
import { SCORING } from "@/lib/karma/scoring.config";
import { getStoredScan, putStoredScan } from "@/lib/karma/db";
import { recordScanRun } from "@/lib/karma/history";
import { after } from "next/server";
import { rememberCheck } from "@/lib/karma/checks";
import { excludedFunders, serverCache, serverRpc, walletRegistry } from "@/lib/karma/registry";
import { allow, tooMany } from "@/lib/karma/throttle";
import { SESSION_COOKIE, botSubject, clientIp, resolveAccess, takeCoin } from "@/lib/karma/access";
import { finishNow, prewarmNow } from "@/lib/karma/coin-now";
import { traced, type Trace } from "@/lib/karma/trace";

const SCAN_TTL = 300;
const DB_FRESH_SECONDS = 1800;
const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export async function GET(_req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!BASE58_ADDRESS.test(mint) && !EVM_ADDRESS.test(mint)) return Response.json({ error: "not a Solana or EVM mint address" }, { status: 400 });
  // A cold scan is ~50-100 RPC calls; this cap is what stands between a looping bot and the RPC budget.
  if (!allow("coin", _req, 10, 12)) return tooMany();

  const ua = _req.headers.get("user-agent") ?? "";
  const cookie = _req.headers.get("cookie")?.match(new RegExp(`(?:^|; )${SESSION_COOKIE}=([^;]+)`))?.[1];
  const ip = clientIp(_req.headers);
  const access = await resolveAccess(cookie ? decodeURIComponent(cookie) : undefined, ip, botSubject(ua, ip));

  // A scan under 30 minutes old is served as is, to anyone. Past that Karma rescans, which counts as a fresh scan; once
  // today's are used, the older scan is still served.
  const key = `coinscan:${mint}`;
  let scan = await serverCache.get<CoinScan>(key);
  let older: CoinScan | null = null;
  if (!scan) {
    const stored = await getStoredScan<CoinScan>(mint);
    if (stored && !stored.scan.partial) {
      if (stored.ageSeconds < DB_FRESH_SECONDS) {
        scan = stored.scan;
        await serverCache.set(key, scan, SCAN_TTL);
      } else older = stored.scan;
    }
  }
  let trace: Trace | null = null;
  if (!scan) {
    const ticket = await takeCoin(access, mint);
    if (!ticket && !older) {
      return Response.json(
        { error: `today's ${access.daily} free fresh scans are used. coins Karma already read stay open. resets 00:00 UTC.`, used: access.used, daily: access.daily },
        { status: 429, headers: { "retry-after": "3600", "cache-control": "private, no-store" } },
      );
    }
    if (!ticket) scan = older!;
    else {
      // The coin page's "now" read starts with the scan (same paid or keyless GeckoTerminal scope) and is stored after.
      let warm: Promise<unknown> = Promise.resolve();
      try {
        const run = () => (access.owner ? withPaidGecko : (f: () => Promise<CoinScan>) => f())(() => {
          warm = prewarmNow(mint, serverCache);
          return scanCoinLive(serverRpc, mint, SCORING, Math.floor(Date.now() / 1000), serverCache, walletRegistry(), excludedFunders());
        });
        // The owner gets where the scan's time went (lib/karma/trace.ts); nobody else's scan is traced.
        if (access.owner) {
          const t = await traced(run);
          scan = t.out;
          trace = t.trace;
        } else scan = await run();
      } catch (e) {
        await ticket.refund();
        return Response.json({ error: (e as Error).message }, { status: 502 });
      }
      await serverCache.set(key, scan, SCAN_TTL);
      await putStoredScan(mint, scan, scan.eligible);
      await recordScanRun(scan, "api"); // append-only wallet history
      const done = scan;
      after(() => finishNow(mint, done, serverCache, warm));
    }
  }
  after(() => rememberCheck(access.wallet, scan)); // the profile's history, after the response

  // The dev block leads with migrated count and the last-10 bundle history. History reads stored
  // scans only here — a fresh scan of ten other mints does not belong on this request.
  let body: CoinScan = scan;
  if (scan.dev?.wallet) {
    const history = await devBundleHistory(scan.dev.wallet, serverCache, { maxFresh: 0 }).catch(() => null);
    const launches = scan.dev.launches;
    const migrated = scan.dev.graduated ?? 0;
    body = {
      ...scan,
      dev: {
        ...scan.dev,
        migrated: launches != null ? migratedLead(migrated, launches, scan.dev.launches_capped, scan.dev.launches_read) : null,
        platform_like: launches != null && isPlatformDeployer(launches, migrated, launchBase(launches, scan.dev.launches_capped, scan.dev.launches_read)),
        bundle_history: history?.rows ?? [],
        bundle_history_note: history?.note ?? "Bundle history unavailable.",
      },
    };
  }

  return Response.json(trace ? { ...body, trace } : body, {
    status: scan.eligible ? 200 : 422,
    // Not on the CDN: the daily limit has to see each request. The server cache does the caching.
    headers: { "cache-control": "private, no-store" },
  });
}
