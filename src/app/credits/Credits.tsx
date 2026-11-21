"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { signInWithWallet, signOut } from "@/lib/karma/client/wallet-signin";

const PACKS = [5, 20, 50];

/** Sign in, send $KARMA to the treasury, claim the credits, make an API key. */
export default function Credits({
  wallet, credits, price, creditUsd, treasury, mint,
}: { wallet: string | null; credits: number; price: number | null; creditUsd: number; treasury: string; mint: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [promoNote, setPromoNote] = useState<string | null>(null);
  const [keys, setKeys] = useState<Array<{ id: string; created: string | null }> | null>(null);

  const run = async (label: string, fn: () => Promise<void>) => {
    setNote(null);
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      setNote((e as Error).message || "cancelled");
    } finally {
      setBusy(null);
    }
  };

  const post = async (action: string, extra: Record<string, string> = {}) => {
    const r = await fetch("/api/credits", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, ...extra }) });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error ?? "failed");
    return j;
  };

  const tokens = (usd: number) => (price ? Math.ceil(usd / price) : null);
  const fmt = (n: number) => n.toLocaleString("en-US");

  if (!treasury || !mint) return <p className="mt-8 text-sm text-zinc-500">payments open soon.</p>;

  return (
    <div className="mt-8 space-y-6">
      <section className={wallet ? "border-4 border-foreground px-5 py-5 shadow-[5px_5px_0_0_var(--foreground)]" : "border-2 border-foreground px-5 py-4"}>
        <p className="silk text-[10px] tracking-[0.1em] text-zinc-500">{wallet ? "YOUR CREDITS" : "1 · SIGN IN"}</p>
        {wallet ? (
          <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className={`text-6xl font-bold leading-none ${credits > 0 ? "text-[#1f7a4d]" : ""}`}>{fmt(credits)}</p>
              <p className="mt-2 text-sm text-zinc-400">
                {credits > 0
                  ? `credits left: ${fmt(credits)} fresh scan${credits === 1 ? "" : "s"}, worth $${(credits * creditUsd).toFixed(2)}.`
                  : "no credits yet: send $KARMA below, then claim."}
              </p>
            </div>
            <p className="text-right text-xs text-zinc-500">
              signed in as <span className="font-mono text-zinc-300">{wallet.slice(0, 4)}…{wallet.slice(-4)}</span>
              <br />
              your checked coins live in <span className="text-zinc-300">MY KARMA</span>, bottom right ·{" "}
              <button onClick={() => run("out", async () => { await signOut(); router.refresh(); })} className="cursor-pointer underline">sign out</button>
            </p>
          </div>
        ) : (
          <>
            <p className="mt-2 text-sm text-zinc-400">sign a message with the wallet you&apos;ll pay from. no transaction, no fees.</p>
            <button onClick={() => run("in", async () => { await signInWithWallet(); router.refresh(); })} disabled={!!busy} className="stamp mt-3 cursor-pointer disabled:opacity-50">
              {busy === "in" ? "CHECK YOUR WALLET…" : "SIGN IN"}
            </button>
          </>
        )}
      </section>

      <section className="border-2 border-foreground px-5 py-4">
        <p className="silk text-[10px] tracking-[0.1em] text-zinc-500">HAVE A CODE?</p>
        <p className="mt-2 text-sm text-zinc-400">{wallet ? "put your code here for free credits. one claim per wallet." : "sign in above, then put your code here for free credits."}</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPromoNote(null);
            run("promo", async () => {
              try {
                const j = await post("promo", { code });
                setPromoNote(`+${fmt(j.added)} credits, ${fmt(j.credits)} now.`);
                setCode("");
                router.refresh();
              } catch (err) {
                setPromoNote((err as Error).message);
              }
            });
          }}
          className="mt-3 flex flex-wrap gap-2"
        >
          <input
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="YOUR CODE"
            aria-label="promo code"
            autoCapitalize="characters"
            spellCheck={false}
            className="min-w-0 flex-1 border-2 border-foreground bg-transparent px-3 py-2 font-mono text-sm uppercase tracking-wider text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
          />
          <button type="submit" disabled={!wallet || !code.trim() || !!busy} className="stamp cursor-pointer disabled:opacity-50">
            {busy === "promo" ? "…" : "CLAIM CODE"}
          </button>
        </form>
        {promoNote ? <p className="mt-3 border-l-2 border-foreground pl-3 text-sm font-semibold text-zinc-200">{promoNote}</p> : null}
      </section>

      <section className="border-2 border-foreground px-5 py-4">
        <p className="silk text-[10px] tracking-[0.1em] text-zinc-500">{wallet && credits > 0 ? "TOP UP · SEND $KARMA" : "2 · SEND $KARMA"}</p>
        <p className="mt-2 text-sm text-zinc-400">
          from that wallet, send $KARMA to the Karma treasury. any amount works: every ${creditUsd.toFixed(2)} of $KARMA is one fresh scan
          {price ? `, at today's price of $${price.toPrecision(2)} a token` : ""}.
        </p>
        <p className="mt-3 border-l-2 border-red-700 pl-3 text-xs leading-relaxed text-zinc-300">
          send from your own wallet (Phantom, Backpack, Solflare), the same one you signed in with. a transfer straight from an exchange
          (Binance, Coinbase, Bybit…) comes from the exchange&apos;s wallet, which you can&apos;t sign in as, so it can&apos;t be claimed.
        </p>
        <p className="mt-3 break-all font-mono text-xs text-zinc-200">{treasury}</p>
        <button onClick={() => navigator.clipboard.writeText(treasury)} className="mt-1 cursor-pointer text-xs underline">copy address</button>
        <p className="mt-3 text-sm text-zinc-200">
          these links <b>send</b> $KARMA, they don&apos;t buy it: the wallet needs $KARMA in it first, or Phantom answers
          &quot;invalid link&quot;. no $KARMA yet?{" "}
          <a href={`https://pump.fun/coin/${mint}`} target="_blank" rel="noopener noreferrer" className="underline">buy it on pump.fun</a> first.
        </p>
        <ul className="mt-3 space-y-1 text-sm text-zinc-300">
          {PACKS.map((usd) => {
            const n = tokens(usd);
            return (
              <li key={usd}>
                ${usd} → {fmt(Math.floor(usd / creditUsd))} scans
                {n ? (
                  <>
                    {" "}· send {fmt(n)} $KARMA ·{" "}
                    <a href={`solana:${treasury}?amount=${n}&spl-token=${mint}&label=Karma&message=${encodeURIComponent(`${Math.floor(usd / creditUsd)} Karma scan credits`)}`} className="underline">
                      open in wallet
                    </a>
                  </>
                ) : null}
              </li>
            );
          })}
        </ul>
      </section>

      <section className="border-2 border-foreground px-5 py-4">
        <p className="silk text-[10px] tracking-[0.1em] text-zinc-500">{wallet && credits > 0 ? "THEN CLAIM" : "3 · CLAIM"}</p>
        <p className="mt-2 text-sm text-zinc-400">once the transfer confirms, Karma reads it off the chain and adds the credits to your wallet. each transfer counts once.</p>
        <button
          onClick={() =>
            run("claim", async () => {
              const j = await post("claim");
              const other = (j.elsewhere as string[]).map((w) => `${w.slice(0, 4)}…${w.slice(-4)}`).join(", ");
              setNote(
                j.claimed.length
                  ? `found ${j.claimed.length} payment${j.claimed.length === 1 ? "" : "s"}: +${fmt(j.claimed.reduce((a: number, c: { credits: number }) => a + c.credits, 0))} credits, ${fmt(j.credits)} now.`
                  : other
                    ? `no payment from this wallet, but there are unclaimed payments from ${other}. if one is yours, sign out and sign in with that wallet.`
                    : "no new payment from this wallet yet. give it a minute after sending.",
              );
              router.refresh();
            })
          }
          disabled={!wallet || !!busy}
          className="stamp-red mt-3 cursor-pointer disabled:opacity-50"
        >
          {busy === "claim" ? "READING THE CHAIN…" : "I'VE SENT IT, CLAIM"}
        </button>
        {note ? <p className="mt-3 border-l-2 border-foreground pl-3 text-sm font-semibold text-zinc-200">{note}</p> : null}
      </section>

      <section className="border-2 border-foreground px-5 py-4">
        <p className="silk text-[10px] tracking-[0.1em] text-zinc-500">API KEY (OPTIONAL)</p>
        <p className="mt-2 text-sm text-zinc-400">
          a key spends this wallet&apos;s credits: one per fresh scan, nothing for a scan someone ran in the last 30 minutes.
        </p>
        <pre className="mt-2 overflow-x-auto text-xs text-zinc-300">curl -H &quot;Authorization: Bearer $KEY&quot; https://karmawtf.app/api/coin/&lt;mint&gt;</pre>
        {key ? (
          <p className="mt-3 break-all font-mono text-xs text-emerald-400">{key}<br /><span className="text-zinc-500">copy it now, it isn&apos;t shown again.</span></p>
        ) : (
          <button onClick={() => run("key", async () => setKey((await post("key")).key))} disabled={!wallet || credits <= 0 || !!busy} className="stamp mt-3 cursor-pointer disabled:opacity-50">
            {busy === "key" ? "…" : "MAKE A KEY"}
          </button>
        )}
        {wallet ? (
          <div className="mt-3 text-xs text-zinc-400">
            <button onClick={() => run("keys", async () => setKeys((await post("keys")).keys))} disabled={!!busy} className="cursor-pointer underline disabled:opacity-50">
              {busy === "keys" ? "…" : "see your keys"}
            </button>
            {keys ? (
              keys.length ? (
                <ul className="mt-2 space-y-1">
                  {keys.map((k) => (
                    <li key={k.id} className="flex flex-wrap items-center gap-3">
                      <span className="font-mono text-zinc-300">{k.id}…</span>
                      <span>{k.created ? `made ${k.created.slice(0, 10)}` : ""}</span>
                      <button onClick={() => run("revoke", async () => setKeys((await post("revoke", { id: k.id })).keys))} disabled={!!busy} className="cursor-pointer underline disabled:opacity-50">revoke</button>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2">no keys on this wallet.</p>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
