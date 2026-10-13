import { getStoredScan } from "@/lib/karma/db";
import { BASE58_ADDRESS, EVM_ADDRESS } from "@/lib/karma/data";
import { shortWallet } from "@/lib/karma/grade-ui";
import { coinCard } from "@/lib/karma/cards/coin-model";
import { cardSvg, emptyCardSvg, svgHeaders } from "@/lib/karma/cards/svg";
import type { CoinScan } from "@/lib/karma/engine/coin";
import { serverCache } from "@/lib/karma/registry";

/**
 * Share image for a coin card. Uses a scan that already exists (memory or the database).
 * Never starts a fresh scan — that is the budgeted /api/coin path.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint: raw } = await params;
  const mint = decodeURIComponent(raw).replace(/\.svg$/, "");
  if (!BASE58_ADDRESS.test(mint) && !EVM_ADDRESS.test(mint)) {
    return new Response(emptyCardSvg("coin", "not a mint", "That is not a coin address."), { headers: svgHeaders });
  }
  const hot = await serverCache.get<CoinScan>(`coinscan:${mint}`);
  const stored = hot && !hot.partial ? hot : (await getStoredScan<CoinScan>(mint))?.scan;
  const scan = stored && !stored.partial ? stored : null;
  const view = scan ? coinCard(scan) : null;
  if (!view) {
    return new Response(emptyCardSvg("coin", shortWallet(mint), "This coin has not been scanned yet, so the card has no holder tape to draw."), {
      headers: { ...svgHeaders, "cache-control": "public, max-age=60" },
    });
  }
  return new Response(cardSvg(view), { headers: svgHeaders });
}
