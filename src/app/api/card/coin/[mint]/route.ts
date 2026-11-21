import { getStoredScan } from "@/lib/karma/db";
import { BASE58_ADDRESS, EVM_ADDRESS } from "@/lib/karma/data";
import { shortWallet } from "@/lib/karma/grade-ui";
import { tradingCoinFromScan } from "@/lib/karma/cards/trading/coin";
import { tradingCardSvg, tradingSvgHeaders } from "@/lib/karma/cards/trading/svg";
import { emptyCardSvg, svgHeaders } from "@/lib/karma/cards/svg";
import type { CoinScan } from "@/lib/karma/engine/coin";

/**
 * Share image for a coin card. The stored coin_scans row only.
 * Never a process cache, and never a fresh scan — that is the budgeted /api/coin path.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint: raw } = await params;
  const mint = decodeURIComponent(raw).replace(/\.svg$/, "");
  if (!BASE58_ADDRESS.test(mint) && !EVM_ADDRESS.test(mint)) {
    return new Response(emptyCardSvg("coin", "not a mint", "That is not a coin address."), { headers: svgHeaders });
  }
  const stored = (await getStoredScan<CoinScan>(mint))?.scan;
  const scan = stored ?? null;
  const view = scan && (scan.summary || scan.partial) ? tradingCoinFromScan(scan) : null;
  if (!view) {
    return new Response(emptyCardSvg("coin", shortWallet(mint), "This coin has not been scanned yet, so the card has no holder tape to draw."), {
      headers: { ...svgHeaders, "cache-control": "public, max-age=60" },
    });
  }
  return new Response(tradingCardSvg(view), { headers: tradingSvgHeaders });
}
