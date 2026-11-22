import { notFound } from "next/navigation";
import PreviewCards from "./ui";
import { tradingCoinFromScan, } from "@/lib/karma/cards/trading/coin";
import { tradingCompactFromIntel } from "@/lib/karma/cards/trading/compact";
import { tradingDevFromInput } from "@/lib/karma/cards/trading/dev";
import { tradingWalletFromReport } from "@/lib/karma/cards/trading/wallet";
import type { CoinScan } from "@/lib/karma/engine/coin";
import type { WalletReport } from "@/lib/karma/data";

export const metadata = { title: "Card preview", robots: { index: false, follow: false } };

const scan = {
  mint: "Mint111111111111111111111111111111111111111",
  chain: "solana",
  symbol: "PEBBLO",
  name: "Pebblo",
  checked_at: 1_763_750_000,
  partial: false,
  holders: [
    { wallet: "a", pct_supply: 8, bundle_id: 1 },
    { wallet: "b", pct_supply: 6, bundle_id: null },
    { wallet: "c", pct_supply: 4, bundle_id: null },
  ],
  holder_clusters: [],
  holder_entry: {
    entries: [{ wallet: "b", pct_supply: 6, after_launch_s: 30, fresh_at_entry: true, via: "buy", from: null, entry_t: 1 }],
    routers: [],
    launch_t: 1,
  },
  token_safety: { program: "spl", severity: "clean", risks: [], checked: true },
  gmgn: { counts: { kol: 0, sniper: 4, bundler: 0, rat_trader: 0, smart: 0, fresh: 0, whale: 0 }, rates: { bot_degen: null }, seeded: 0 },
  market: { mcap_usd: 84200 },
  summary: {
    top_n: 3, pct_kol: 0, pct_bad_kol: 0, pct_fresh: 6, pct_bundled: 8, pct_unknown: 80,
    pct_infra_excluded: 0, top1_pct: 8, top5_pct: 18, top10_pct: 31, holder_count: 214, signals: [], verdict: "", readout: [],
  },
  dev: null, creator: null, creator_fanout: null, holder_sample: null, holder_behavior: null, market_structure: null,
  fresh_flow: null, sibling_overlap: null, project_wallets: null, eligible: true, refusal_reasons: [], provisional: false,
  age_seconds: 3600, volume_24h_usd: 0, logo_url: null, bundles: [], evm_holder_book: null, chart_ref: null,
} as unknown as CoinScan;

const report = {
  wallet: "Fh3q111111111111111111111111111111111111",
  handle: null,
  computed_at: 1_763_750_000,
  config_version: "v",
  trust: {
    karma: 48, grade: "C", title: "Coinflip", grade_floored: false, n: 20,
    dump_rate: 0.2, rug_rate: 0.1, dump_rate_observed: 0.2, rug_rate_observed: 0.1,
    dump_vs_market: 1, rug_vs_market: 1, karma_low: 40, karma_high: 56, evidence_weight: 0.5,
    confidence: "medium", opportunity: { two_x_rate: 0.3, vs_market: 1, reliability: 0.6 },
    verdict: "About as often as a typical caller, followers got a 2x shot on 6 of 20 scored calls.",
    model: "v5", priors_version: "v", as_of: 1, win_rate: 0.3,
  },
  scan: {},
  score: {
    wallet: "Fh3q111111111111111111111111111111111111", n_tokens: 20, wins: 6, losses: 4, dumps: 2, rugs: 1,
    neutrals: 7, follower_hit_rate: 0.3, median_copy_return: 0.1, dump_rate: 0.1, rug_rate: 0.05,
    wallet_realized_pnl_sol: 12.4, longest_win_streak: 2, unproven: false, karma_score: 48, grade: "C",
    title: "Coinflip", confidence: "medium", verdict: "scored",
  },
  tokens: [],
} as unknown as WalletReport;

/** Design preview only. Production returns 404 so fixture numbers never render there. */
export default function Page() {
  if (process.env.VERCEL_ENV === "production") notFound();
  const now = 1_763_750_000 * 1000;
  return (
    <PreviewCards
      models={[
        tradingCoinFromScan(scan, now),
        tradingWalletFromReport(report, 3)!,
        tradingDevFromInput({
          wallet: "9Qm21111111111111111111111111111111111111",
          computedAt: 1_763_750_000,
          launches: 41,
          capped: false,
          read: 41,
          settled: 38,
          drew: 9,
          dumps: 3,
          bought: 9,
          grade: "C",
          verdict: "9 of 38 settled launches drew buyers. Sold out at a profit on 3 of 9 held.",
          standing: null,
          dumpVsMarket: 1,
          alive: 3,
          recent: Array.from({ length: 12 }, (_, i) => ({
            symbol: "L" + i,
            ath_usd: i % 3 === 0 ? 24000 : 4000,
            created: 1_763_000_000 + i * 86400,
            drew_buyers: i % 3 === 0,
            settled: true,
          })),
        }, now),
        tradingCompactFromIntel({
          mint: scan.mint,
          symbol: "PEBBLO",
          level: "partial",
          onRecord: 0,
          nowMs: now,
          deeper: ["launch"],
          failures: [{ input: "holders", reason: "the read didn't come back" }],
        }),
      ]}
    />
  );
}
