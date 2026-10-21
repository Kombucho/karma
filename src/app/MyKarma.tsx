"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { signInWithWallet } from "@/lib/karma/client/wallet-signin";
import Term from "@/components/Term";

type Verdict = "clean" | "caution" | "coordinated" | "danger";
type State = "holding" | "stopped" | "took profit" | "rode out";
interface Coin { mint: string; symbol: string | null; at: number; verdict: Verdict | null; pnl: number | null; state: State | null; peak: number | null; now: number | null }
interface Me {
  wallet: string | null;
  credits?: number;
  credit_usd?: number;
  stake?: number;
  coins?: Coin[];
}

const WORD: Record<Verdict, string> = { clean: "NO RED FLAGS", caution: "CAUTION", coordinated: "COORDINATED", danger: "DANGER" };
const TONE: Record<Verdict, string> = {
  clean: "bg-[#1f7a4d] text-background",
  caution: "bg-amber-500 text-foreground",
  coordinated: "bg-[#c02a17] text-background",
  danger: "bg-[#c02a17] text-background",
};

const usd = (n: number) => `${n < 0 ? "−" : "+"}$${Math.abs(n).toLocaleString("en-US")}`;
/** Where the $100 trade stands, in a word. */
const mult = (x: number) => (x >= 10 ? `${Math.round(x)}×` : x >= 1 ? `${x.toFixed(1)}×` : x >= 0.01 ? `${x.toFixed(2)}×` : "~0×");
const STATE: Record<State, string> = { holding: "holding", stopped: "stopped out", "took profit": "half sold, riding", "rode out": "sold" };
function ago(t: number) {
  const s = Date.now() / 1000 - t;
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))}m`;
  if (s < 86400) return `${Math.round(s / 3600)}h`;
  return `${Math.round(s / 86400)}d`;
}

/**
 * The corner profile, on every page: credits left, and on open, the coins this wallet checked and a $100 human trade on
 * each from the moment Karma checked it (lib/karma/trader.ts). Signed out, it's an invitation to sign in so checks are kept.
 */
export default function MyKarma() {
  const router = useRouter();
  const path = usePathname();
  const [lite, setLite] = useState<Me | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // The balance, per page: cheap (one row), so the pill stays current after a scan spends a credit.
  useEffect(() => {
    fetch("/api/me?lite=1").then((r) => r.json()).then(setLite).catch(() => setLite({ wallet: null }));
  }, [path]);

  const load = useCallback(() => {
    setMe(null);
    setErr(null);
    fetch("/api/me").then((r) => r.json()).then((j: Me & { error?: string }) => (j.error ? setErr(j.error) : setMe(j))).catch(() => setErr("couldn't load, try again"));
  }, []);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);

  if (!lite) return null;
  const signedIn = !!lite.wallet;

  return (
    <>
      <button
        onClick={() => {
          if (!open && lite?.wallet) load();
          setOpen(!open);
        }}
        aria-expanded={open}
        className="silk fixed bottom-4 right-4 z-40 cursor-pointer border-2 border-foreground bg-background px-3 py-2 text-[11px] tracking-[0.1em] text-foreground shadow-[3px_3px_0_0_var(--foreground)] hover:bg-foreground hover:text-background"
      >
        {signedIn ? `MY KARMA · ${(lite.credits ?? 0).toLocaleString("en-US")} CREDITS` : "MY KARMA"}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="My Karma"
          className="fixed inset-x-0 bottom-0 z-50 max-h-[80vh] overflow-y-auto border-t-2 border-foreground bg-background shadow-[0_-4px_0_0_var(--foreground)] sm:inset-x-auto sm:bottom-16 sm:right-4 sm:w-[24rem] sm:border-2 sm:shadow-[4px_4px_0_0_var(--foreground)]"
        >
          <div className="flex items-center justify-between border-b-2 border-foreground px-4 py-2">
            <p className="silk text-[11px] tracking-[0.12em]">MY KARMA</p>
            <button onClick={() => setOpen(false)} className="cursor-pointer px-1 text-sm" aria-label="close">✕</button>
          </div>

          {!signedIn ? (
            <div className="px-4 py-5 text-sm leading-relaxed">
              <p>Sign in with your wallet and Karma keeps every coin you check, your credits, and what you&apos;d have made aping them.</p>
              <p className="mt-2 text-xs text-zinc-500">You sign a message, not a transaction. No fees.</p>
              <button
                disabled={busy}
                onClick={async () => {
                  setErr(null);
                  setBusy(true);
                  try {
                    await signInWithWallet();
                    setLite(await (await fetch("/api/me?lite=1")).json());
                    load();
                    router.refresh();
                  } catch (e) {
                    setErr((e as Error).message || "cancelled");
                  } finally {
                    setBusy(false);
                  }
                }}
                className="stamp mt-4 cursor-pointer disabled:opacity-50"
              >
                {busy ? "CHECK YOUR WALLET…" : "SIGN IN"}
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-end justify-between border-b border-zinc-300 px-4 py-4">
                <div>
                  <p className="text-4xl font-bold leading-none">{(me?.credits ?? lite.credits ?? 0).toLocaleString("en-US")}</p>
                  <p className="mt-1 text-xs text-zinc-500">credits left · one per fresh scan</p>
                </div>
                <div className="text-right text-xs">
                  <p className="font-mono text-zinc-500">{lite.wallet!.slice(0, 4)}…{lite.wallet!.slice(-4)}</p>
                  <Link href="/credits" onClick={() => setOpen(false)} className="underline">top up →</Link>
                </div>
              </div>

              {!me ? (
                <p className="silk animate-pulse px-4 py-6 text-center text-[11px] tracking-[0.12em] text-zinc-500">{err ?? "PRICING YOUR CHECKS…"}</p>
              ) : !me.coins?.length ? (
                <p className="px-4 py-6 text-sm text-zinc-500">No checks yet. Open any coin while signed in and it lands here, with what it&apos;s done since.</p>
              ) : (
                <>
                  <div className="border-b border-zinc-300 px-4 py-3">
                    <p className="text-sm leading-snug">
                      <Term k="IF YOU APED">${me.stake} into each coin</Term> the moment Karma checked it, traded like a person would: half sold at 2×,
                      the rest when it drops 40% off its high, all of it if it halves first.
                    </p>
                    <p className="mt-1 text-[11px] text-zinc-500">2% fees a trade. A what-if, not your real trades.</p>
                  </div>
                  <ul>
                    {me.coins.map((c) => (
                      <li key={c.mint} className="border-b border-zinc-200 last:border-0">
                        <Link href={`/coin/${c.mint}`} onClick={() => setOpen(false)} className="block px-4 py-2 no-underline hover:bg-foreground/5">
                          <span className="flex items-center gap-2 text-sm">
                            <span className="w-20 truncate font-semibold">{c.symbol ? `$${c.symbol}` : `${c.mint.slice(0, 4)}…`}</span>
                            {c.verdict ? <span className={`silk px-1.5 py-0.5 text-[9px] tracking-[0.08em] ${TONE[c.verdict]}`}>{WORD[c.verdict]}</span> : null}
                            <span className="text-xs text-zinc-500">{ago(c.at)} ago</span>
                            <span className={`ml-auto font-mono text-sm font-semibold ${c.pnl == null ? "text-zinc-400" : c.pnl >= 0 ? "text-[#1f7a4d]" : "text-[#c02a17]"}`}>{c.pnl == null ? "—" : usd(c.pnl)}</span>
                          </span>
                          {c.now != null ? (
                            <span className="mt-0.5 block text-[11px] text-zinc-500">
                              since you checked: {c.peak != null ? <>peaked <span className="text-zinc-300">{mult(c.peak)}</span> · </> : null}now{" "}
                              <span className={c.now >= 1 ? "text-[#1f7a4d]" : "text-[#c02a17]"}>{mult(c.now)}</span>
                              {c.state ? ` · ${STATE[c.state]}` : ""}
                            </span>
                          ) : null}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      ) : null}
    </>
  );
}
