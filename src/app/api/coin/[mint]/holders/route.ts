import { BASE58_ADDRESS, EVM_ADDRESS } from "@/lib/karma/data";
import { gateCoinRead } from "@/lib/karma/read-gate";
import { getStoredScan } from "@/lib/karma/db";
import type { CoinScan } from "@/lib/karma/engine/coin";
import { holdersNow } from "@/lib/karma/holders-now";
import { HOLDERS_NOT_SCANNED, READ_GAVE_UP } from "@/lib/karma/read-copy";
import { logRead } from "@/lib/karma/verdict-settle";
import { allow, tooMany } from "@/lib/karma/throttle";
import { VERDICT_HARD_CAP_MS } from "@/lib/karma/verdict-limits";

/**
 * `GET /api/coin/<mint>/holders`: the holder record (WHO HOLDS IT NOW) from the coin's last stored scan, for the
 * fast verdict at the top of the page. Never runs a scan: no stored scan → available: false, and the page's own
 * scan fills it in. The page keeps asking until the hard cap.
 */
export const maxDuration = 180;
export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!BASE58_ADDRESS.test(mint) && !EVM_ADDRESS.test(mint)) return Response.json({ error: "not a coin address" }, { status: 400 });
  if (!allow("holders", req, 30, 60)) return tooMany();
  const gated = await gateCoinRead(req, mint);
  if (gated) return gated;
  const t0 = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<{ available: false; reason: string; status: "failed" }>((resolve) => {
    timer = setTimeout(() => resolve({ available: false, reason: READ_GAVE_UP, status: "failed" }), VERDICT_HARD_CAP_MS);
  });
  const read = async () => {
    const stored = await getStoredScan<CoinScan>(mint).catch(() => null);
    if (!stored?.scan?.eligible || !stored.scan.holders?.length) return { available: false as const, reason: HOLDERS_NOT_SCANNED };
    const hn = await holdersNow(mint, stored.scan.holders, stored.scan.checked_at).catch(() => null);
    if (!hn) return { available: false as const, reason: "couldn't read holders" };
    return {
      available: true as const,
      scanned_at: stored.scan.checked_at,
      bad_pct: hn.bad_pct,
      good_pct: hn.good_pct,
      unknown_pct: hn.unknown_pct,
      bad: hn.rows.filter((r) => r.verdict === "bad").map((r) => ({ wallet: r.wallet, pct: r.pct, tags: r.tags, handle: r.handle })),
    };
  };
  const body = await Promise.race([read(), timeout]);
  if (timer) clearTimeout(timer);
  logRead("holders", body.available === true, Date.now() - t0);
  // Not a public CDN copy: a stored scan can be gated, and a miss must not be cached as the answer.
  return Response.json(body, { headers: { "cache-control": "private, no-store" } });
}
