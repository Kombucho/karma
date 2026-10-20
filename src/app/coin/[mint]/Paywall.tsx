"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { signInWithWallet, signOut } from "@/lib/karma/client/wallet-signin";

/**
 * What a visitor meets once today's free fresh scans are spent: sign in with a wallet that has credits, or get some.
 * Credits are bought with $KARMA on /credits; scans anyone ran in the last 30 minutes stay free.
 */
export default function Paywall({ used, daily, wallet, price }: { used: number; daily: number; wallet: string | null; price: number }) {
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
      <p className="silk text-sm tracking-[0.14em] text-zinc-300">OUT OF FREE FRESH SCANS</p>
      <p className="mt-3 text-sm leading-relaxed text-zinc-400">
        you&apos;ve used {used} of your {daily} free fresh scans today. a fresh scan pulls every holder and funder live off the chain, and that costs
        real RPC. coins anyone scanned in the last 30 minutes, and every caller card, stay free.
      </p>
      <p className="mt-5 silk text-[10px] tracking-[0.08em] text-zinc-500">SCAN MORE WITH $KARMA</p>
      <p className="mt-2 text-sm text-zinc-300">
        credits are <span className="font-semibold">${price.toFixed(2)} a fresh scan</span>, paid in $KARMA: $5 buys 100. the same credits power an API key.
      </p>
      {wallet ? (
        <p className="mt-4 text-xs text-zinc-500">
          signed in as <span className="font-mono">{wallet.slice(0, 4)}…{wallet.slice(-4)}</span>, no credits left ·{" "}
          <button onClick={async () => { await signOut(); router.refresh(); }} className="cursor-pointer underline hover:text-zinc-300">sign out</button>
        </p>
      ) : null}
      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Link href="/credits" className="stamp-red no-underline">GET CREDITS →</Link>
        {wallet ? null : (
          <button onClick={signIn} disabled={busy} className="stamp cursor-pointer disabled:opacity-50">
            {busy ? "CHECK YOUR WALLET…" : "I HAVE CREDITS, SIGN IN"}
          </button>
        )}
      </div>
      {err ? <p className="mt-3 text-xs text-red-400">{err}</p> : null}
      <p className="mt-4 text-xs text-zinc-600">free scans reset at 00:00 UTC.</p>
    </div>
  );
}
