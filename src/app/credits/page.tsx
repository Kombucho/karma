import type { Metadata } from "next";
import { cookies } from "next/headers";
import { SESSION_COOKIE, FREE_DAILY, readSession } from "@/lib/karma/access";
import { CREDIT_USD, HOLDER_USD, TREASURY, creditsOf, karmaPriceUsd } from "@/lib/karma/credits";
import Credits from "./Credits";

export const metadata: Metadata = {
  title: "Credits — Karma",
  description: "Karma runs on $KARMA: holders read stored coin scans free; fresh scans and the API are $0.05 a scan in $KARMA.",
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
      <h1 className="mt-2 text-2xl font-bold">Karma runs on $KARMA</h1>
      <div className="mt-4 space-y-2 text-sm leading-relaxed text-zinc-400">
        <p>
          Caller cards, the board and the proof are open to everyone. Coin scans work like this:
        </p>
        <ul className="space-y-1">
          <li>· <span className="text-zinc-200">hold ${HOLDER_USD}+ of $KARMA</span> and every coin Karma has already read is free to open. sign in below so Karma can see your bag.</li>
          <li>· a <span className="text-zinc-200">fresh scan</span> pulls every holder, funder and fan-out live off the chain: <span className="text-zinc-200">${CREDIT_USD.toFixed(2)} a scan</span> in credits, paid in $KARMA. $5 buys 100.</li>
          <li>· everyone gets {FREE_DAILY} coin reads a day free.</li>
        </ul>
        <p>The same credits pay for API calls, with a key you make below.</p>
      </div>
      <Credits wallet={wallet} credits={credits} price={price} creditUsd={CREDIT_USD} treasury={TREASURY} mint={MINT} />
    </main>
  );
}
