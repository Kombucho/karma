"use client";

import { useEffect, useState } from "react";
import type { ChartHealth } from "@/lib/karma/sources/ta";

/**
 * The price chart, nothing on top of it: GeckoTerminal's embed on the coin's deepest pool, plus links out. Karma used
 * to read the chart here too (Jev's levels, patterns and odds of where price goes next); that came out on 20 Oct 2026
 * because forecasting price isn't Karma's edge and the reads didn't hold up. What holds the money is who holds it.
 */
const GMGN_CHAIN: Record<string, string> = { solana: "sol", bsc: "bsc", base: "base", eth: "eth" };

export default function ChartPanel({ mint, chartNetwork }: { mint: string; chartNetwork: string | null }) {
  const [pool, setPool] = useState<string | null | undefined>(chartNetwork ? undefined : null);
  useEffect(() => {
    if (!chartNetwork) return;
    let live = true;
    fetch(`/api/chart/${chartNetwork}/${mint}`)
      .then((r) => (r.ok ? (r.json() as Promise<ChartHealth>) : null))
      .then((h) => live && setPool(h?.enough && h.pool ? h.pool : null))
      .catch(() => live && setPool(null));
    return () => {
      live = false;
    };
  }, [mint, chartNetwork]);

  if (!chartNetwork || pool === null) return null;
  return (
    <div className="border-t-2 border-white/10 px-6 py-5">
      <p className="silk text-[10px] tracking-[0.1em] text-zinc-500">▶ CHART</p>
      {pool === undefined ? (
        <p className="mt-3 animate-pulse text-sm text-zinc-500">loading the chart…</p>
      ) : (
        <div className="mt-3 overflow-hidden rounded-sm border border-white/10" style={{ height: 360 }}>
          <iframe
            title="chart"
            src={`https://www.geckoterminal.com/${chartNetwork}/pools/${pool}?embed=1&info=0&swaps=0&grayscale=0&light_chart=0`}
            className="h-full w-full"
            loading="lazy"
            allow="clipboard-write"
          />
        </div>
      )}
      <p className="mt-2 text-[11px] text-zinc-600">
        full chart on{" "}
        <a href={`https://gmgn.ai/${GMGN_CHAIN[chartNetwork] ?? "sol"}/token/${mint}`} target="_blank" rel="noopener noreferrer" className="underline hover:text-zinc-400">
          GMGN
        </a>{" "}
        or{" "}
        <a href={`https://www.geckoterminal.com/${chartNetwork}/pools/${pool ?? ""}`} target="_blank" rel="noopener noreferrer" className="underline hover:text-zinc-400">
          GeckoTerminal
        </a>
        .
      </p>
    </div>
  );
}
