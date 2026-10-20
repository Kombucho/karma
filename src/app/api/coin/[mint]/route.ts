import { scanCoin, type CoinScan } from "@/lib/karma/engine/coin";
import { isPlatformDeployer, migratedLead } from "@/lib/karma/cards/model";
import { devBundleHistory } from "@/lib/karma/dev-bundle-history";
import { SCORING } from "@/lib/karma/scoring.config";
import { getStoredScan, putStoredScan } from "@/lib/karma/db";
import { recordScanRun } from "@/lib/karma/history";
import { excludedFunders, serverCache, serverRpc, walletRegistry } from "@/lib/karma/registry";
import { allow, tooMany } from "@/lib/karma/throttle";
import { SESSION_COOKIE, canFreshScan, clientIp, recordFreshScan, resolveAccess } from "@/lib/karma/access";
import { CREDIT_USD, botSubject, keyFrom, walletForKey } from "@/lib/karma/credits";

const SCAN_TTL = 300;
const DB_FRESH_SECONDS = 1800;
/** What a script or an out-of-credits caller is told: the price and where to get a key. */
const API_PITCH = {
  message: `Karma's API is paid in $KARMA: send $KARMA to the treasury, get credits at $${CREDIT_USD} a fresh scan, and an API key that spends them. Scans anyone ran in the last 30 minutes stay free.`,
  credits: "https://karmawtf.app/credits",
  usage: "Authorization: Bearer <key>",
};
const BASE58_ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM_ADDRESS = /^0x[0-9a-fA-F]{40}$/;

export async function GET(_req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!BASE58_ADDRESS.test(mint) && !EVM_ADDRESS.test(mint)) return Response.json({ error: "not a Solana or EVM mint address" }, { status: 400 });
  // A cold scan is ~50-100 RPC calls; this cap is what stands between a looping bot and the RPC budget.
  if (!allow("coin", _req, 10, 12)) return tooMany();

  const key = `coinscan:${mint}`;
  let scan = await serverCache.get<CoinScan>(key);
  if (!scan) {
    const stored = await getStoredScan<CoinScan>(mint);
    const ua = _req.headers.get("user-agent") ?? "";
    const apiKey = keyFrom(_req.headers);
    const keyWallet = await walletForKey(apiKey);
    if (stored && stored.ageSeconds < DB_FRESH_SECONDS && !stored.scan.partial) {
      scan = stored.scan;
      await serverCache.set(key, scan, SCAN_TTL);
    } else if (apiKey && !keyWallet) {
      return Response.json({ error: "unknown API key", api: API_PITCH }, { status: 401 });
    } else {
      const cookie = _req.headers.get("cookie")?.match(new RegExp(`(?:^|; )${SESSION_COOKIE}=([^;]+)`))?.[1];
      const bot = keyWallet ? null : botSubject(ua, clientIp(_req.headers));
      const access = await resolveAccess(cookie ? decodeURIComponent(cookie) : undefined, clientIp(_req.headers), keyWallet, bot);
      if (!canFreshScan(access))
        return Response.json(
          keyWallet
            ? { error: "this key's wallet is out of credits", credits: 0, api: API_PITCH }
            : { error: `out of free fresh scans today (${access.daily} a day): Karma's API runs on $KARMA credits`, used: access.used, daily: access.daily, api: API_PITCH },
          { status: 402 },
        );
      try {
        scan = await scanCoin(serverRpc, mint, SCORING, Math.floor(Date.now() / 1000), serverCache, walletRegistry(), excludedFunders());
      } catch (e) {
        return Response.json({ error: (e as Error).message }, { status: 502 });
      }
      await recordFreshScan(access);
      await serverCache.set(key, scan, SCAN_TTL);
      await putStoredScan(mint, scan, scan.eligible);
      await recordScanRun(scan, "api"); // append-only wallet history
    }
  }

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
        migrated: launches != null ? migratedLead(migrated, launches, scan.dev.launches_capped) : null,
        platform_like: launches != null && isPlatformDeployer(launches, migrated),
        bundle_history: history?.rows ?? [],
        bundle_history_note: history?.note ?? "Bundle history unavailable.",
      },
    };
  }

  return Response.json(body, {
    status: scan.eligible ? 200 : 422,
    headers: { "cache-control": `public, s-maxage=${SCAN_TTL}, stale-while-revalidate=60` },
  });
}
