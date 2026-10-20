import type { Metadata } from "next";
import { cookies } from "next/headers";
import { SESSION_COOKIE, FREE_DAILY, readSession } from "@/lib/karma/access";
import { CREDIT_USD, TREASURY, creditsOf, karmaPriceUsd } from "@/lib/karma/credits";
import Credits from "./Credits";

export const metadata: Metadata = {
  title: "Credits — Karma",
  description: "Fresh coin scans and Karma's API, paid in $KARMA.",
};
export const dynamic = "force-dynamic";

const MINT = process.env.NEXT_PUBLIC_KARMA_MINT ?? "";

/** Buy scan credits with $KARMA, claim them, get an API key. */
export default async function CreditsPage() {
  const wallet = readSession((await cookies()).get(SESSION_COOKIE)?.value);
  const [credits, price] = await Promise.all([wallet ? creditsOf(wallet) : Promise.resolve(0), karmaPriceUsd()]);
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-5 py-10">
      <p className="silk text-[10px] tracking-[0.14em] text-zinc-500">KARMA CREDITS</p>
      <h1 className="mt-2 text-2xl font-bold">Fresh scans and the API, paid in $KARMA</h1>
      <div className="mt-4 space-y-2 text-sm leading-relaxed text-zinc-400">
        <p>
          Everything Karma has already read stays free: caller cards, the board, and any coin someone scanned in the last 30 minutes. A
          <span className="text-zinc-200"> fresh scan</span> pulls every holder, funder and fan-out live off the chain, and that costs real
          servers. You get {FREE_DAILY} free a day; after that it&apos;s <span className="text-zinc-200">${CREDIT_USD.toFixed(2)} a scan</span>,
          paid in $KARMA. $5 buys 100.
        </p>
        <p>The same credits pay for API calls, one per fresh scan, with a key you make below.</p>
      </div>
      <Credits wallet={wallet} credits={credits} price={price} creditUsd={CREDIT_USD} treasury={TREASURY} mint={MINT} />
    </main>
  );
}
