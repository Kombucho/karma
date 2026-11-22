import { BASE58_ADDRESS } from "@/lib/karma/data";
import { tradingDevFromInput } from "@/lib/karma/cards/trading/dev";
import { tradingCardSvg, tradingSvgHeaders } from "@/lib/karma/cards/trading/svg";
import { emptyCardSvg, svgHeaders } from "@/lib/karma/cards/svg";
import { devReport } from "@/lib/karma/dev-karma";
import { serverCache, serverRpc } from "@/lib/karma/registry";
import { allow, tooMany } from "@/lib/karma/throttle";

/**
 * Share image for a dev card. Reads the stored dev report and stored bundle scans.
 * Does not start a fresh coin scan — that belongs to the bundles route, one mint at a time.
 */
export async function GET(req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  const { wallet: raw } = await params;
  const wallet = decodeURIComponent(raw).replace(/\.svg$/, "");
  if (!BASE58_ADDRESS.test(wallet)) {
    return new Response(emptyCardSvg("dev", "not a wallet", "That is not a Solana address."), { headers: svgHeaders });
  }
  if (!allow("card", req, 20, 30)) return tooMany();

  const report = await devReport(serverRpc, wallet, serverCache).catch(() => null);
  if (!report) {
    return new Response(emptyCardSvg("dev", wallet.slice(0, 4) + "…" + wallet.slice(-4), "No pump.fun launches on record for this wallet."), { headers: svgHeaders });
  }
  const view = tradingDevFromInput({
    wallet,
    computedAt: report.computed_at,
    launches: report.launches,
    capped: report.capped,
    read: report.read ?? null,
    settled: report.settled,
    drew: report.drew ?? null,
    dumps: report.dumps,
    bought: report.bought,
    grade: report.trust?.grade ?? null,
    verdict: report.trust?.verdict ?? null,
    standing: report.standing?.text ?? null,
    dumpVsMarket: report.trust?.dump_vs_market ?? null,
    alive: report.recent.filter((l) => (l.mcap_usd ?? 0) >= 5000).length,
    recent: report.recent.map((l) => ({
      symbol: l.symbol,
      ath_usd: l.ath_usd,
      created: l.created,
      drew_buyers: l.drew_buyers,
      settled: l.settled,
    })),
  });
  return new Response(tradingCardSvg(view), { headers: tradingSvgHeaders });
}
