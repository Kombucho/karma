import { BASE58_ADDRESS } from "@/lib/karma/data";
import { devCard, type DevCardInput } from "@/lib/karma/cards/model";
import { cardSvg, emptyCardSvg, svgHeaders } from "@/lib/karma/cards/svg";
import { devBundleHistory } from "@/lib/karma/dev-bundle-history";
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
  const history = await devBundleHistory(wallet, serverCache, { maxFresh: 0 }).catch(() => ({
    rows: [],
    note: "Bundle history unavailable right now.",
  }));
  const input: DevCardInput = {
    wallet,
    launches: report.launches,
    capped: report.capped,
    graduated: report.graduated,
    alive: null,
    holdsPct: null,
    ageLabel: null,
    trust: report.trust
      ? {
          grade: report.trust.grade,
          title: report.trust.title,
          karma: report.trust.karma,
          verdict: report.trust.verdict,
          confidence: report.trust.confidence,
          floored: report.trust.floored,
          dump_vs_market: report.trust.dump_vs_market,
          ship_capped: report.trust.ship_capped,
          factory: report.trust.factory,
        }
      : null,
    dumps: report.dumps,
    bought: report.bought,
    settled: report.drew != null ? report.settled : null,
    drew: report.drew ?? null,
    history: history.rows,
    historyNote: history.note,
  };
  return new Response(cardSvg(devCard(input)), { headers: svgHeaders });
}
