import type { Metadata } from "next";
import Link from "next/link";
import { getFeeWalletSol } from "@/lib/karma/fee-wallet";
import {
  FEE_WALLET,
  KARMA_MINT,
  PRICES_AS_OF,
  ROADMAP,
  solscanAccount,
  solscanToken,
  solscanTx,
  type RoadmapItem,
  type RoadmapStatus,
} from "@/lib/karma/roadmap";

export const metadata: Metadata = {
  title: "The roadmap — Karma",
  description:
    "What $Karma creator fees are spent on. Karma runs on free tiers. Fees go to one wallet and only to the items on this page.",
};

export const revalidate = 300;

const STATUS: Record<RoadmapStatus, { label: string; className: string }> = {
  planned: { label: "PLANNED", className: "border-foreground text-foreground" },
  funded: { label: "FUNDED", className: "border-amber-400 bg-amber-500/10 text-amber-400" },
  bought: { label: "BOUGHT", className: "border-green-500 bg-green-500/10 text-green-400" },
};

function formatSol(sol: number): string {
  return sol.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

export default async function RoadmapPage() {
  const sol = await getFeeWalletSol();

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-3 pb-16 pt-4 sm:px-5">
      <section className="border-2 border-foreground">
        <div className="silk flex items-center justify-between bg-foreground px-3 py-2 text-[10px] tracking-[0.1em] text-background">
          <span>▶ WHERE THE FEES GO</span>
          <span className="opacity-60">READ ONLY</span>
        </div>
        <div className="bg-background px-4 py-5 sm:px-6">
          <h1 className="text-2xl font-bold tracking-tight">the roadmap</h1>
          <p className="serif mt-3 max-w-2xl text-[17px] leading-relaxed">
            karma runs entirely on free tiers. creator fees from $karma go to this wallet and are
            spent only on the items below.
          </p>
          <p className="serif mt-2 max-w-2xl text-[15px] leading-relaxed text-zinc-400">
            one of those items was bought by the owner, not from the wallet. this is a spending
            list. it is not a promise about the token.
          </p>

          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <div className="ink-box px-4 py-4">
              <p className="silk text-[10px] tracking-[0.1em] text-zinc-500">FEE WALLET</p>
              <a
                href={solscanAccount(FEE_WALLET)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 block break-all text-xs underline underline-offset-2"
              >
                {FEE_WALLET}
              </a>
              {sol === null ? (
                <p className="serif mt-4 text-[15px] leading-snug text-zinc-500">
                  the balance didn&apos;t load. the wallet above is still the one.
                </p>
              ) : (
                <p className="mt-4 text-3xl font-bold tnum">
                  {formatSol(sol)}
                  <span className="silk ml-2 text-[11px] font-normal tracking-[0.08em] text-zinc-500">SOL</span>
                </p>
              )}
              <p className="silk mt-2 text-[9px] tracking-[0.08em] text-zinc-500">
                LIVE BALANCE · CACHED · NO SIGNING
              </p>
            </div>

            <div className="ink-box px-4 py-4">
              <p className="silk text-[10px] tracking-[0.1em] text-zinc-500">$KARMA MINT · PUMP.FUN</p>
              <a
                href={solscanToken(KARMA_MINT)}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-2 block break-all text-xs underline underline-offset-2"
              >
                {KARMA_MINT}
              </a>
              <p className="serif mt-4 text-[15px] leading-snug text-zinc-400">
                creator fees from this mint land in the wallet beside it. solscan has both.
              </p>
            </div>
          </div>
        </div>
      </section>

      <p className="silk mt-8 text-[10px] tracking-[0.08em] text-zinc-500">THE ITEMS</p>

      <div className="mt-3 flex flex-col gap-3">
        {ROADMAP.map((item) => (
          <Item key={item.id} item={item} />
        ))}
      </div>

      <p className="mt-6 text-center text-xs text-zinc-600">
        prices cited {PRICES_AS_OF}.{" "}
        <Link href="/" className="underline">
          back to karma
        </Link>
        {" · "}
        <Link href="/methodology" className="underline">
          how it grades
        </Link>
      </p>
    </main>
  );
}

function Item({ item }: { item: RoadmapItem }) {
  const status = STATUS[item.status];
  const tx = item.paymentTx?.trim() || null;
  return (
    <section id={item.id} className="border-2 border-foreground scroll-mt-4">
      <div className="silk bg-foreground px-3 py-2 text-[10px] tracking-[0.1em] text-background">
        {item.kicker}
      </div>
      <div className="flex items-start justify-between gap-3 px-4 py-4 sm:px-5">
        <h2 className="text-[15px] leading-snug">{item.title}</h2>
        <div className="shrink-0 text-right">
          <span className={`silk inline-block border-2 px-2 py-1 text-[10px] tracking-[0.08em] ${status.className}`}>
            {status.label}
          </span>
          {item.payer === "owner" ? (
            <p className="silk mt-1 text-[9px] tracking-[0.08em] text-zinc-500">OWNER, NOT FEES</p>
          ) : null}
          {tx ? (
            <a
              href={solscanTx(tx)}
              target="_blank"
              rel="noopener noreferrer"
              className="silk mt-1 block text-[9px] tracking-[0.08em] underline"
            >
              PAYMENT TX
            </a>
          ) : null}
        </div>
      </div>
      <div className="grid border-t-2 border-foreground sm:grid-cols-2">
        <Cell label="FREE TIER NOW">
          <p>{item.freeTier}</p>
          <p className="silk mt-2 text-[9px] tracking-[0.06em]">
            {item.sources.map((source, i) => (
              <span key={source.href}>
                {i > 0 ? " · " : null}
                <a href={source.href} target="_blank" rel="noopener noreferrer" className="text-foreground underline">
                  {source.label}
                </a>
              </span>
            ))}
          </p>
        </Cell>
        <Cell label="THE UPGRADE" className="border-t-2 border-foreground sm:border-t-0 sm:border-l-2">
          <p>{item.upgrade}</p>
        </Cell>
        <Cell label="MONTHLY COST" className="border-t-2 border-foreground">
          <p className="font-sans text-xl font-bold tnum text-foreground">{item.monthlyCost}</p>
          <p className="mt-2">{item.costNote}</p>
          {item.priceHref && item.priceLabel ? (
            <p className="silk mt-2 text-[9px] tracking-[0.06em]">
              <a href={item.priceHref} target="_blank" rel="noopener noreferrer" className="text-foreground underline">
                {item.priceLabel}
              </a>
              {item.monthlyCost === "TBD" ? null : (
                <>
                  {" · as of "}
                  {PRICES_AS_OF}
                </>
              )}
            </p>
          ) : null}
        </Cell>
        <Cell label="WHAT CHANGES" className="border-t-2 border-foreground sm:border-l-2">
          <p>{item.improvement}</p>
        </Cell>
      </div>
    </section>
  );
}

function Cell({ label, children, className = "" }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={`px-4 py-4 sm:px-5 ${className}`}>
      <p className="silk text-[10px] tracking-[0.1em] text-zinc-500">{label}</p>
      <div className="serif mt-2 text-[15px] leading-snug text-zinc-400">{children}</div>
    </div>
  );
}
