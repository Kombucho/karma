"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { signInWithWallet, signOut } from "@/lib/karma/client/wallet-signin";

/**
 * What a visitor meets once today's free coin reads are spent: sign in with a wallet that holds $KARMA (stored scans
 * free) or has credits, or get some on /credits.
 */
export default function Paywall({ used, daily, wallet, price, holderUsd }: { used: number; daily: number; wallet: string | null; price: number; holderUsd: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const signIn = async () => {
    setErr(null);
    setBusy(true);
    try {
      await signInWithWallet();
      router.refresh();
    } catch (e) {
      setErr((e as Error).message || "cancelled");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="px-6 py-8">
      <p className="silk text-sm tracking-[0.14em] text-zinc-300">OUT OF FREE COIN READS</p>
      <p className="mt-3 text-sm leading-relaxed text-zinc-400">
        you&apos;ve used {used} of your {daily} free coin reads today. caller cards, the board and the proof stay open to everyone.
      </p>
      <p className="mt-5 silk text-[10px] tracking-[0.08em] text-zinc-500">KARMA RUNS ON $KARMA</p>
      <ul className="mt-2 space-y-1 text-sm text-zinc-300">
        <li>· hold <span className="font-semibold">${holderUsd}+ of $KARMA</span>: every coin Karma has already read is free</li>
        <li>· or get credits: <span className="font-semibold">${price.toFixed(2)} a scan</span>, paid in $KARMA ($5 buys 100), and they power an API key</li>
      </ul>
      {wallet ? (
        <p className="mt-4 text-xs text-zinc-500">
          signed in as <span className="font-mono">{wallet.slice(0, 4)}…{wallet.slice(-4)}</span>: under ${holderUsd} of $KARMA and no credits left ·{" "}
          <button onClick={async () => { await signOut(); router.refresh(); }} className="cursor-pointer underline hover:text-zinc-300">sign out</button>
        </p>
      ) : null}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Link href="/credits" className="stamp-red no-underline">GET CREDITS →</Link>
        {wallet ? null : (
          <button onClick={signIn} disabled={busy} className="stamp cursor-pointer disabled:opacity-50">
            {busy ? "CHECK YOUR WALLET…" : "I HOLD $KARMA, SIGN IN"}
          </button>
        )}
      </div>
      {err ? <p className="mt-3 text-xs text-red-400">{err}</p> : null}
      <p className="mt-4 text-xs text-zinc-600">free reads reset at 00:00 UTC.</p>
    </div>
  );
}
