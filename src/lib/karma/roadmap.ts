/**
 * Public /roadmap. Edit this file to change a line, its price citation, or its status.
 *
 * Tick an item by setting `status` to "funded" or "bought".
 * `payer` is "fees" when the fee wallet pays, "owner" when the owner pays out of pocket.
 * When a fee-wallet payment is on-chain, paste the signature into `paymentTx`.
 * Leave `paymentTx` null when there is no signature to show.
 * Leave `monthlyCost` as "TBD" when a figure can't be confirmed. Don't guess.
 */

export const FEE_WALLET = "9dzEwtrH4p54sgQDYWbPMPfcjRDBD3sUwayfdmUBmn3v";
export const KARMA_MINT = "5LFvaxzuXx938EEsKFadEkbnoxURQv5UShaHaFf8pump";

/** Date the provider pricing pages were read. Bump this when a citation is rechecked. */
export const PRICES_AS_OF = "13 Oct 2026";

export type RoadmapStatus = "planned" | "funded" | "bought";
export type RoadmapPayer = "fees" | "owner";

export interface RoadmapSource {
  label: string;
  href: string;
}

export interface RoadmapItem {
  id: string;
  /** Short silk header, already uppercase. */
  kicker: string;
  title: string;
  /** The free-tier limit as this repo actually hits it. */
  freeTier: string;
  sources: RoadmapSource[];
  upgrade: string;
  /** Display string. "TBD" when the figure is not confirmed. */
  monthlyCost: string;
  costNote: string;
  priceHref: string | null;
  priceLabel: string | null;
  improvement: string;
  status: RoadmapStatus;
  payer: RoadmapPayer;
  /** Solana signature of a fee-wallet payment. Null means no link. */
  paymentTx: string | null;
}

export function solscanAccount(address: string): string {
  return `https://solscan.io/account/${address}`;
}

export function solscanToken(mint: string): string {
  return `https://solscan.io/token/${mint}`;
}

export function solscanTx(signature: string): string {
  return `https://solscan.io/tx/${signature}`;
}

const GH = "https://github.com/Kombucho/karma";

export const ROADMAP: RoadmapItem[] = [
  {
    id: "price-api",
    kicker: "01 · CANDLES",
    title: "paid price and candle api",
    freeTier:
      "geckoterminal's public api. this repo paces it at about 28 calls a minute under a published cap of about 30, and it still 429s below that when the ip is shared. a cold wallet with 10 calls took 2m22s. the free tier is the floor.",
    sources: [
      { label: "PR #10", href: `${GH}/pull/10` },
      { label: "geckoterminal.ts", href: `${GH}/blob/main/src/lib/karma/sources/geckoterminal.ts` },
    ],
    upgrade:
      "a paid coingecko api plan. that is how geckoterminal sells the on-chain price and candle endpoints.",
    monthlyCost: "TBD",
    costNote:
      "bought by the owner, not from the fee wallet. no payment tx is listed, and the receipt is not published here, so the amount stays TBD.",
    priceHref: "https://www.coingecko.com/en/api/pricing",
    priceLabel: "CoinGecko API pricing",
    improvement:
      "candle reads for a wallet's calls are meant to leave that free-tier pace, so a cold 10-call lookup is not stuck around two and a half minutes. the scanner still uses the public api until the plan is wired in.",
    status: "bought",
    payer: "owner",
    paymentTx: null,
  },
  {
    id: "rpc",
    kicker: "02 · RPC",
    title: "paid solana rpc",
    freeTier:
      "alchemy's free tier. getSignaturesForAddress is throttled above about 0.7 requests a second, measured 11 Oct 2026, whatever the method's documented compute cost says.",
    sources: [
      { label: "PR #8", href: `${GH}/pull/8` },
      { label: "solana.ts", href: `${GH}/blob/main/src/lib/karma/sources/solana.ts` },
    ],
    upgrade:
      "alchemy pay as you go. the pricing page starts throughput at 300 requests a second, against the free-tier method throttle above.",
    monthlyCost: "$0.525 / 1M CU",
    costNote:
      "billed monthly on use. the pricing page lists no flat monthly fee and no upfront commitment. as of " +
      PRICES_AS_OF +
      ".",
    priceHref: "https://www.alchemy.com/pricing",
    priceLabel: "Alchemy pricing",
    improvement:
      "signature history can run at the paid plan's rate instead of queueing at about 0.7/s, so wallet and coin scans that page getSignaturesForAddress spend less time waiting.",
    status: "planned",
    payer: "fees",
    paymentTx: null,
  },
  {
    id: "vercel",
    kicker: "03 · HOST",
    title: "vercel pro",
    freeTier:
      "the hobby plan. cron jobs can run only once a day, so the board warmer is 06:00 UTC and the quant job is 07:30 UTC. one run has about 260 seconds before the function limit.",
    sources: [
      { label: "PR #5", href: `${GH}/pull/5` },
      { label: "vercel.json", href: `${GH}/blob/main/vercel.json` },
      { label: "Vercel cron limits", href: "https://vercel.com/docs/cron-jobs/usage-and-pricing" },
    ],
    upgrade:
      "vercel pro. cron jobs are included, and a job can be scheduled as often as once a minute instead of once a day.",
    monthlyCost: "$20",
    costNote: "per month. as of " + PRICES_AS_OF + ".",
    priceHref: "https://vercel.com/pricing",
    priceLabel: "Vercel pricing",
    improvement:
      "the board can refresh more often than the free daily cron. on hobby a schedule that runs more than once a day fails deployment.",
    status: "planned",
    payer: "fees",
    paymentTx: null,
  },
  {
    id: "supabase",
    kicker: "04 · STORE",
    title: "supabase pro",
    freeTier:
      "supabase's free postgres. the daily cron deletes coin scans after 30 days, wallet facts after 60, and wallet history after 90, so the free tier never fills. the free plan itself lists a 500 MB database and pauses a project after a week idle.",
    sources: [
      { label: "schema.sql", href: `${GH}/blob/main/db/schema.sql` },
      { label: "warm cron", href: `${GH}/blob/main/src/app/api/cron/warm/route.ts` },
    ],
    upgrade:
      "supabase pro. 8 GB of disk per project, and a paid project is not paused for inactivity. the plan's compute credit covers one micro database.",
    monthlyCost: "$25",
    costNote: "per month, before usage past the included quotas. as of " + PRICES_AS_OF + ".",
    priceHref: "https://supabase.com/pricing",
    priceLabel: "Supabase pricing",
    improvement:
      "stored reports — coin scans, holder books, wallet history, caller reports — can grow past the trims that exist only to stay inside the free database.",
    status: "planned",
    payer: "fees",
    paymentTx: null,
  },
];
