import { BASE58_ADDRESS, EVM_ADDRESS } from "@/lib/karma/data";
import { gateCoinRead } from "@/lib/karma/read-gate";
import { getStoredScan } from "@/lib/karma/db";
import type { CoinScan } from "@/lib/karma/engine/coin";
import { attachSleuth, coinNow, storedNow } from "@/lib/karma/coin-now";
import { serverCache } from "@/lib/karma/registry";
import { allow, tooMany } from "@/lib/karma/throttle";

/**
 * `GET /api/coin/<mint>/now`: the coin as it is today (lib/karma/coin-now.ts) from its last stored scan plus a fresh
 * read of the last day's trades. Loaded after the page renders: a cold read pages the trade feed for ~10–40s.
 */

export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!BASE58_ADDRESS.test(mint) && !EVM_ADDRESS.test(mint)) return Response.json({ error: "not a coin address" }, { status: 400 });
  if (!allow("coin-now", req, 10, 60)) return tooMany();
  const gated = await gateCoinRead(req, mint);
  if (gated) return gated;
  const stored = await getStoredScan<CoinScan>(mint).catch(() => null);
  if (!stored?.scan?.eligible || !stored.scan.holders?.length) return Response.json({ available: false });
  // A fresh scan builds this read alongside itself and stores it: serve that copy (or wait for it) when there is one.
  const now = (await storedNow(mint, stored.scan.checked_at).catch(() => null)) ?? (await coinNow(mint, stored.scan, serverCache).catch(() => null));
  if (!now) return Response.json({ available: false });
  return Response.json({ available: true, ...attachSleuth(now) }, { headers: { "cache-control": "public, s-maxage=300" } });
}
