"use client";

import { useEffect, useState } from "react";
import TradingCard from "@/components/trading-card/TradingCard";
import DevLaunches, { type Launch as FullLaunch } from "./DevLaunches";
import { tradingDevFromInput, type DevLaunchBar } from "@/lib/karma/cards/trading/dev";
import type { Grade } from "@/lib/karma/types";

/**
 * Dev card for a wallet that has launched pump.fun coins. The migrated count leads.
 * Bundle percents load from stored scans, then one missing launch may be scanned in the background.
 * Renders nothing for a wallet that has not launched (the API remembers that).
 */

interface Launch {
  mint: string;
  symbol: string | null;
  mcap_usd: number | null;
}

interface Dev {
  is_dev: boolean | null;
  wallet?: string;
  launches?: number;
  capped?: boolean;
  read?: number;
  graduated?: number;
  settled?: number;
  dumps?: number;
  bought?: number;
  drew?: number;
  trust?: {
    grade: Grade;
    title: string;
    karma: number;
    verdict: string;
    confidence: string;
    floored: boolean;
    dump_vs_market: number;
  } | null;
  standing?: { kind: string; label: string; text: string } | null;
  recent?: Array<Launch & Partial<FullLaunch> & { ath_usd?: number | null; created?: number; drew_buyers?: boolean; settled?: boolean }>;
  computed_at?: number;
}

export interface DevSeed {
  wallet: string;
  launches: number | null;
  capped: boolean;
  read?: number | null;
  graduated: number | null;
  alive: number | null;
  holdsPct: number | null;
  ageLabel: string | null;
}

interface History {
  rows: Array<{ mint: string; pct_bundled: number | null }>;
  note: string;
}

const ALIVE_MCAP = 5000;

export default function DevCard({ wallet, seed }: { wallet: string; seed?: DevSeed | null }) {
  const [dev, setDev] = useState<Dev | null>(null);
  const [history, setHistory] = useState<History | null>(null);
  const [historyState, setHistoryState] = useState<"loading" | "ok" | "err">("loading");

  useEffect(() => {
    let live = true;
    const loadHistory = () => {
      const apply = (b: History) => {
        if (!live) return;
        setHistory(b);
        setHistoryState("ok");
      };
      // Stored scans first, so the tape is not blank while one missing mint is scanned.
      fetch(`/api/dev/${wallet}/bundles`, { method: "POST" })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
        .then((b: History & { can_fill?: boolean }) => {
          apply(b);
          if (!live || !b.can_fill || !b.rows.some((row) => row.pct_bundled == null)) return;
          fetch(`/api/dev/${wallet}/bundles?fill=1`, { method: "POST" })
            .then((r) => (r.ok ? r.json() : null))
            .then((next) => {
              if (next) apply(next);
            })
            .catch(() => undefined);
        })
        .catch(() => {
          if (!live) return;
          setHistoryState("err");
        });
    };
    // A wallet page does not know yet if this address launches coins. Ask first, and only then
    // spend a bundle-history request. A coin page already passed a seed, so the history can start now.
    if (seed) loadHistory();
    fetch(`/api/dev/${wallet}`, { method: "POST" })
      .then((r) => r.json())
      .then((j: Dev) => {
        if (!live) return;
        setDev(j);
        if (j.is_dev === true && !seed) loadHistory();
      })
      .catch(() => {
        if (live) setDev({ is_dev: null });
      });
    return () => {
      live = false;
    };
  }, [wallet, seed]);

  const fromApi = dev?.is_dev === true;
  if (!fromApi && !seed) return null;
  if (dev?.is_dev === false && !seed) return null;

  const launches = fromApi ? (dev!.launches ?? null) : (seed?.launches ?? null);
  const aliveFromRecent =
    fromApi && dev!.recent ? dev!.recent.filter((l) => (l.mcap_usd ?? 0) >= ALIVE_MCAP).length : null;

  const recent: DevLaunchBar[] = (fromApi ? dev!.recent ?? [] : []).map((l) => ({
    symbol: l.symbol,
    ath_usd: l.ath_usd ?? null,
    created: l.created ?? 0,
    drew_buyers: l.drew_buyers ?? null,
    settled: l.settled ?? false,
  }));
  const card = tradingDevFromInput({
    wallet,
    computedAt: fromApi ? (dev!.computed_at ?? null) : null,
    launches,
    capped: fromApi ? !!dev!.capped : !!seed?.capped,
    read: fromApi ? (dev!.read ?? null) : (seed?.read ?? null),
    settled: fromApi ? (dev!.settled ?? null) : null,
    drew: fromApi ? (dev!.drew ?? null) : null,
    dumps: fromApi ? (dev!.dumps ?? null) : null,
    bought: fromApi ? (dev!.bought ?? null) : null,
    grade: fromApi ? (dev!.trust?.grade ?? null) : null,
    verdict: fromApi ? (dev!.trust?.verdict ?? null) : null,
    standing: fromApi ? (dev!.standing?.text ?? null) : null,
    dumpVsMarket: fromApi ? (dev!.trust?.dump_vs_market ?? null) : null,
    alive: seed?.alive ?? aliveFromRecent,
    recent,
    loading: !fromApi,
  });

  return (
    <div className="flex flex-col items-center">
      <TradingCard model={card} theme="dark" />
      {history?.note ? <p className="mt-2 max-w-sm text-center text-[11px] text-zinc-500">{history.note}</p> : historyState === "err" ? <p className="mt-2 text-center text-[11px] text-zinc-500">Launch-share history is unavailable right now.</p> : null}
      {fromApi && dev!.recent?.length ? <DevLaunches launches={dev!.recent.slice(0, 10) as FullLaunch[]} /> : null}
      <p className="mt-2 text-center text-[11px] text-zinc-400">
        <a href={`/api/card/dev/${wallet}`} className="underline hover:text-foreground">
          dev card image
        </a>
      </p>
    </div>
  );
}
