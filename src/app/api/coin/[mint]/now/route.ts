import { BASE58_ADDRESS, EVM_ADDRESS } from "@/lib/karma/data";
import { gateCoinRead } from "@/lib/karma/read-gate";
import { getStoredScan } from "@/lib/karma/db";
import type { CoinScan } from "@/lib/karma/engine/coin";
import { attachSleuth, coinNow, storedNow } from "@/lib/karma/coin-now";
import { insidersSection } from "@/lib/karma/insiders-section";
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
  if (!stored?.scan?.eligible || !stored.scan.holders?.length) {
    return Response.json({ available: false, insiders_section: insidersSection({ state: "scanning" }) }, { headers: { "cache-control": "private, no-store" } });
  }
  // A fresh scan builds this read alongside itself and stores it: serve that copy (or wait for it) when there is one.
  let now = null as Awaited<ReturnType<typeof coinNow>> | null;
  let fail: string | null = null;
  try {
    now = (await storedNow(mint, stored.scan.checked_at).catch(() => null)) ?? (await coinNow(mint, stored.scan, serverCache));
  } catch (e) {
    fail = String((e as Error).message || "the holder read didn't finish").replace(/https?:\/\/\S+/gi, "the chain").slice(0, 160);
  }
  if (!now) return Response.json({ available: false, insiders_section: insidersSection({ state: "failed", reason: fail || "the holder read didn't finish" }) }, { headers: { "cache-control": "private, no-store" } });
  const stamped = attachSleuth(now);
  return Response.json(
    { available: true, ...stamped, insiders_section: stamped.insiders_section ?? insidersSection({ state: "ready", groups: stamped.insiders ?? [] }) },
    { headers: { "cache-control": "private, no-store" } },
  );
}
