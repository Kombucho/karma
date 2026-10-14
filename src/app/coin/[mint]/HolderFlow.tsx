"use client";

import { useEffect, useState } from "react";

/**
 * SELLING RIGHT NOW: what the top holders bought and sold in the last 24h, loaded after the page renders (the
 * trade feed takes a while to page). A top holder selling while the chart still looks fine is the early tell.
 */
interface Flow { wallet: string; bought_sol: number; sold_sol: number; buys: number; sells: number; last_sell_at: number | null; last_sell_sig: string | null; via?: string | null }
interface Resp { available: boolean; from?: number; to?: number; complete?: boolean; wallets?: Flow[] }

const sh = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;

export default function HolderFlow({ mint, holders }: { mint: string; holders: Array<{ wallet: string; pct: number }> }) {
  const [r, setR] = useState<Resp | null>(null);
  const key = holders.map((h) => h.wallet).join(",");
  useEffect(() => {
    fetch(`/api/coin/${mint}/flow?w=${key}`)
      .then((x) => x.json())
      .then((j: Resp) => setR(j))
      .catch(() => setR({ available: false }));
  }, [mint, key]);

  if (!r) return <p className="mt-2 text-xs text-zinc-600">reading the last 24h of trades for these holders…</p>;
  if (!r.available || !r.wallets) return null;
  const pct = new Map(holders.map((h) => [h.wallet, h.pct]));
  const sellers = r.wallets.filter((w) => w.sold_sol > 0).sort((a, b) => b.sold_sol - a.sold_sol);
  const buyers = r.wallets.filter((w) => w.bought_sol > 0 && w.sold_sol === 0);
  const hours = r.from && r.to ? Math.max(1, Math.round((r.to - r.from) / 3600)) : 24;
  const span = r.complete ? "the last 24h" : `the last ${hours}h (as far back as the feed read)`;
  return (
    <div className="mt-3 border-t border-white/10 pt-2 text-xs">
      <p className={sellers.length ? "text-red-300" : "text-zinc-400"}>
        {sellers.length
          ? `${sellers.length} of the top ${holders.length} sold in ${span}: ${sellers.reduce((a, w) => a + w.sold_sol, 0).toFixed(1)} SOL out.`
          : `None of the top ${holders.length} sold in ${span}.`}
        {buyers.length ? ` ${buyers.length} added without selling.` : ""}
      </p>
      {sellers.length ? (
        <ul className="mt-1 space-y-0.5 text-zinc-400">
          {sellers.slice(0, 6).map((w) => (
            <li key={w.wallet}>
              <a href={`/w/${w.wallet}`} className="font-mono text-zinc-200 hover:underline">{sh(w.wallet)}</a> (holds {pct.get(w.wallet)?.toFixed(1)}%) sold{" "}
              {w.sold_sol.toFixed(2)} SOL in {w.sells} trade{w.sells === 1 ? "" : "s"}
              {w.via ? <span className="text-zinc-500"> via {w.via}</span> : null}
              {w.last_sell_sig ? (
                <>
                  {" "}
                  · <a href={`https://solscan.io/tx/${w.last_sell_sig}`} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted">last sell</a>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
