"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

/**
 * Dev Karma: shown on any wallet that has launched pump.fun coins. Renders nothing for a wallet that
 * hasn't (the API remembers that, so the check costs one request once).
 */

interface Launch {
  mint: string;
  name: string | null;
  symbol: string | null;
  created: number;
  settled: boolean;
  graduated: boolean;
  mcap_usd: number | null;
  vs_ath: number | null;
  dev_bought: boolean;
  dev_sold_frac: number | null;
  dev_pnl_usd: number | null;
  dumped: boolean;
  block0_others_pct: number | null;
  bundled: boolean | null;
}

interface Dev {
  is_dev: boolean | null;
  launches?: number;
  capped?: boolean;
  settled?: number;
  graduated?: number;
  dumps?: number;
  bought?: number;
  bundles?: number;
  checked?: number;
  trust?: {
    karma: number;
    karma_low: number;
    karma_high: number;
    grade: string;
    title: string;
    floored: boolean;
    dump_vs_market: number;
    bundle_vs_market: number;
    graduation_rate: number;
    confidence: string;
    verdict: string;
  } | null;
  recent?: Launch[];
}

const TONE: Record<string, string> = {
  S: "text-emerald-300", A: "text-emerald-300", B: "text-lime-300", C: "text-amber-300", D: "text-orange-400", F: "text-red-400",
};
const x = (v: number) => `${v.toFixed(2)}×`;
const usd = (n: number | null) => (n === null ? "–" : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${Math.round(n)}`);

export default function DevCard({ wallet }: { wallet: string }) {
  const [dev, setDev] = useState<Dev | null>(null);

  useEffect(() => {
    fetch(`/api/dev/${wallet}`, { method: "POST" })
      .then((r) => r.json())
      .then((j: Dev) => setDev(j))
      .catch(() => setDev({ is_dev: null }));
  }, [wallet]);

  if (!dev || dev.is_dev !== true) return null;
  const t = dev.trust;

  return (
    <div className="kcard mb-5 overflow-hidden">
      <div className="kcard-bar silk flex items-center justify-between gap-3 px-3.5 py-2.5 text-[9px] tracking-[0.14em] text-zinc-600">
        <span className="text-background">DEV KARMA</span>
        <span>
          {dev.launches}
          {dev.capped ? "+" : ""} PUMP.FUN LAUNCH{dev.launches === 1 ? "" : "ES"}
        </span>
      </div>

      {t ? (
        <div className="flex items-stretch border-b-2" style={{ borderColor: "#2a2823" }}>
          <div className={`silk grid w-24 shrink-0 place-items-center border-r-2 text-5xl font-bold ${TONE[t.grade] ?? ""}`} style={{ borderColor: "#2a2823" }}>
            {t.grade}
          </div>
          <div className="min-w-0 px-5 py-4">
            <p className={`silk text-lg font-bold ${TONE[t.grade] ?? ""}`}>{t.title.toUpperCase()} DEV</p>
            <p className="mt-1.5 text-sm leading-snug text-zinc-300">{t.verdict}</p>
            <p className="mt-1.5 text-xs tnum text-zinc-500">
              {t.karma}/100 · 95% band {t.karma_low}–{t.karma_high} · {t.confidence} confidence
              {t.floored ? " · capped by the dump floor" : ""}
            </p>
          </div>
        </div>
      ) : (
        <div className="border-b-2 px-6 py-4 text-sm text-zinc-400" style={{ borderColor: "#2a2823" }}>
          Launched {dev.launches} coin{dev.launches === 1 ? "" : "s"}, all minutes old. Nothing settled to grade yet.
        </div>
      )}

      <div className="grid grid-cols-3 border-b-2 text-center" style={{ borderColor: "#2a2823" }}>
        <div className="border-r-2 px-2 py-3" style={{ borderColor: "#2a2823" }}>
          <p className="kscore text-xl tnum text-zinc-100">{t ? x(t.dump_vs_market) : "–"}</p>
          <p className="silk mt-1 text-[9px] tracking-[0.1em] text-zinc-500">DUMPS ON BUYERS</p>
          <p className="mt-0.5 text-[11px] text-zinc-600">{dev.dumps} of {dev.bought} held</p>
        </div>
        <div className="border-r-2 px-2 py-3" style={{ borderColor: "#2a2823" }}>
          <p className="kscore text-xl tnum text-zinc-100">{t && dev.checked ? x(t.bundle_vs_market) : "–"}</p>
          <p className="silk mt-1 text-[9px] tracking-[0.1em] text-zinc-500">BUNDLED LAUNCHES</p>
          <p className="mt-0.5 text-[11px] text-zinc-600">{dev.bundles} of {dev.checked} checked</p>
        </div>
        <div className="px-2 py-3">
          <p className="kscore text-xl tnum text-zinc-100">{t ? `${Math.round(t.graduation_rate * 100)}%` : "–"}</p>
          <p className="silk mt-1 text-[9px] tracking-[0.1em] text-zinc-500">GRADUATED</p>
          <p className="mt-0.5 text-[11px] text-zinc-600">{dev.graduated} of {dev.settled} · not scored</p>
        </div>
      </div>

      {dev.recent?.length ? (
        <ul className="divide-y divide-white/10 px-6 py-2 text-xs">
          {dev.recent.slice(0, 8).map((l) => (
            <li key={l.mint} className="flex items-baseline gap-3 py-1.5">
              <Link href={`/coin/${l.mint}`} className="min-w-0 flex-1 truncate text-zinc-200 hover:underline">
                {l.symbol ? `$${l.symbol}` : `${l.mint.slice(0, 4)}…`}
                <span className="ml-2 text-zinc-600">{new Date(l.created * 1000).toISOString().slice(0, 10)}</span>
              </Link>
              <span className="shrink-0 whitespace-nowrap tnum text-zinc-500">
                {usd(l.mcap_usd)}
                {l.vs_ath !== null ? ` · ${Math.round(l.vs_ath * 100)}% of ATH` : ""}
              </span>
              <span
                className={`w-28 shrink-0 whitespace-nowrap text-right ${l.dumped ? "text-red-400" : l.bundled ? "text-orange-400" : l.graduated ? "text-emerald-300" : "text-zinc-500"}`}
              >
                {!l.settled ? "under a day" : l.dumped ? "dev dumped" : l.bundled ? `bundled ${l.block0_others_pct?.toFixed(0)}%` : l.graduated ? "graduated" : l.dev_bought ? "dev held" : "no dev bag"}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="px-6 pb-3 text-[11px] leading-relaxed text-zinc-600">
        A dump is a launch where the dev sold ≥80% of their bag in profit and the coin now sits ≥80% under its high. Bundled
        means other wallets ended the creation block with ≥20% of supply. Rates are against the pump.fun dev norm, shrunk
        toward it when the record is thin. Graduation is shown, never scored.
      </p>
    </div>
  );
}
