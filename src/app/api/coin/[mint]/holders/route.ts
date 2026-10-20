import { BASE58_ADDRESS, EVM_ADDRESS } from "@/lib/karma/data";
import { gateCoinRead } from "@/lib/karma/read-gate";
import { getStoredScan } from "@/lib/karma/db";
import type { CoinScan } from "@/lib/karma/engine/coin";
import { holdersNow } from "@/lib/karma/holders-now";
import { allow, tooMany } from "@/lib/karma/throttle";

/**
 * `GET /api/coin/<mint>/holders`: the holder record (WHO HOLDS IT NOW) from the coin's last stored scan, for the
 * fast verdict at the top of the page. Never runs a scan: no stored scan → available: false, and the page's own
 * scan fills it in.
 */
export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!BASE58_ADDRESS.test(mint) && !EVM_ADDRESS.test(mint)) return Response.json({ error: "not a coin address" }, { status: 400 });
  if (!allow("holders", req, 30, 60)) return tooMany();
  const gated = await gateCoinRead(req, mint);
  if (gated) return gated;
  const stored = await getStoredScan<CoinScan>(mint).catch(() => null);
  if (!stored?.scan?.eligible || !stored.scan.holders?.length) return Response.json({ available: false });
  const hn = await holdersNow(mint, stored.scan.holders, stored.scan.checked_at).catch(() => null);
  if (!hn) return Response.json({ available: false });
  return Response.json(
    { available: true, scanned_at: stored.scan.checked_at, bad_pct: hn.bad_pct, good_pct: hn.good_pct, unknown_pct: hn.unknown_pct, bad: hn.rows.filter((r) => r.verdict === "bad").map((r) => ({ wallet: r.wallet, pct: r.pct, tags: r.tags, handle: r.handle })) },
    { headers: { "cache-control": "public, s-maxage=120" } },
  );
}
