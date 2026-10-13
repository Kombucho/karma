import { BASE58_ADDRESS, getLatestWalletReport } from "@/lib/karma/data";
import { callerBasis, callerCard } from "@/lib/karma/cards/model";
import { cardSvg, emptyCardSvg, svgHeaders } from "@/lib/karma/cards/svg";

/** Share image for a caller card. Same numbers as the wallet page. */
export async function GET(_req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  const { wallet: raw } = await params;
  const wallet = decodeURIComponent(raw).replace(/\.svg$/, "");
  if (!BASE58_ADDRESS.test(wallet)) {
    return new Response(emptyCardSvg("caller", "not a wallet", "That is not a Solana address."), { headers: svgHeaders });
  }
  const report = await getLatestWalletReport(wallet);
  if (!report?.trust) {
    return new Response(emptyCardSvg("caller", report?.handle ? `@${report.handle}` : wallet.slice(0, 4), "No graded public calls. Nothing to put on a card."), {
      headers: svgHeaders,
    });
  }
  const handle = report.identity?.x_username ?? report.handle ?? null;
  return new Response(cardSvg(callerCard({ handle, wallet, trust: report.trust, tokens: report.tokens, basis: callerBasis(report) })), { headers: svgHeaders });
}
