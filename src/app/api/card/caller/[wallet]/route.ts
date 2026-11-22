import { BASE58_ADDRESS, getLatestWalletReport } from "@/lib/karma/data";
import { tradingWalletFromReport } from "@/lib/karma/cards/trading/wallet";
import { tradingCardSvg, tradingSvgHeaders } from "@/lib/karma/cards/trading/svg";
import { emptyCardSvg, svgHeaders } from "@/lib/karma/cards/svg";
import { getRelations } from "@/lib/karma/relations";
import { shortWallet } from "@/lib/karma/grade-ui";

/** Share image for a caller card. Same numbers as the wallet page. */
export async function GET(_req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  const { wallet: raw } = await params;
  const wallet = decodeURIComponent(raw).replace(/\.svg$/, "");
  if (!BASE58_ADDRESS.test(wallet)) {
    return new Response(emptyCardSvg("caller", "not a wallet", "That is not a Solana address."), { headers: svgHeaders });
  }
  const report = await getLatestWalletReport(wallet);
  if (!report?.trust) {
    return new Response(emptyCardSvg("caller", shortWallet(wallet), "No graded public calls. Nothing to put on a card."), {
      headers: svgHeaders,
    });
  }
  const related = (await getRelations([wallet])).get(wallet);
  const view = tradingWalletFromReport(report, related ? related.length : null);
  if (!view) {
    return new Response(emptyCardSvg("caller", shortWallet(wallet), "No graded public calls. Nothing to put on a card."), { headers: svgHeaders });
  }
  return new Response(tradingCardSvg(view), { headers: tradingSvgHeaders });
}
