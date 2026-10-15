"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CARD, TONE_FILL } from "@/lib/karma/cards/palette";

/**
 * A dev's last launches, newest first: how high each went, where it is now, and what the dev did with their own
 * bag. Click one for its first day as a chart (/api/launch), re-rendered here, with the dev's position beside it.
 * Everything in the list comes from the dev report (pump.fun's creator list + the dev's position per coin).
 */

export interface Launch {
  mint: string;
  name: string | null;
  symbol: string | null;
  created: number;
  settled: boolean;
  graduated: boolean;
  mcap_usd: number | null;
  ath_usd: number | null;
  vs_ath: number | null;
  dev_bought: boolean;
  dev_sold_frac: number | null;
  dev_pnl_usd: number | null;
  dumped: boolean;
  block0_others_pct: number | null;
  bundled: boolean | null;
}

const usd = (n: number | null) =>
  n == null ? "–" : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k` : `$${Math.round(n)}`;
function ago(t: number): string {
  const s = Date.now() / 1000 - t;
  return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`;
}
const name = (l: Launch) => (l.symbol ? `$${l.symbol}` : l.name ?? `${l.mint.slice(0, 4)}…`);

/** What the dev did with their own bag on this launch, in words. */
function devLine(l: Launch): { text: string; tone: string } {
  if (!l.dev_bought) return { text: l.settled ? "dev didn't buy" : "dev's position read after 24h", tone: CARD.dim };
  const sold = l.dev_sold_frac ?? 0;
  const pnl = l.dev_pnl_usd != null ? ` ${l.dev_pnl_usd >= 0 ? "+" : "−"}${usd(Math.abs(l.dev_pnl_usd))}` : "";
  if (l.dumped) return { text: `dev sold ${Math.round(sold * 100)}%${pnl}, then it died`, tone: TONE_FILL.dump };
  if (sold >= 0.8) return { text: `dev sold ${Math.round(sold * 100)}%${pnl}`, tone: CARD.body };
  if (sold > 0) return { text: `dev sold ${Math.round(sold * 100)}%, holds the rest`, tone: CARD.body };
  return { text: "dev still holds", tone: CARD.body };
}

export default function DevLaunches({ launches }: { launches: Launch[] }) {
  const [open, setOpen] = useState<Launch | null>(null);
  if (!launches.length) return null;
  return (
    <section className="mt-4 border-2 px-5 py-4" style={{ background: CARD.ground, borderColor: CARD.rule }}>
      <p className="silk text-[10px] tracking-[0.1em]" style={{ color: CARD.dim }}>LAST {launches.length} LAUNCHES</p>
      <p className="mt-1 text-[12px]" style={{ color: CARD.dim }}>How high each went, where it is now, and what the dev did with their own bag. Click one for its first day.</p>
      <ul className="mt-3 divide-y" style={{ borderColor: CARD.rule }}>
        {launches.map((l) => {
          const d = devLine(l);
          const now = l.vs_ath != null ? Math.round(l.vs_ath * 100) : null;
          return (
            <li key={l.mint} style={{ borderColor: CARD.rule }}>
              <button onClick={() => setOpen(l)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 py-2 text-left hover:opacity-90">
                <span className="w-28 shrink-0 truncate text-[13px] font-semibold" style={{ color: CARD.ink }}>{name(l)}</span>
                <span className="w-16 shrink-0 text-[11px]" style={{ color: CARD.dim }}>{ago(l.created)}</span>
                <span className="w-36 shrink-0 text-[12px] tnum" style={{ color: CARD.body }}>
                  peak {usd(l.ath_usd)} <span style={{ color: CARD.dim }}>→ {usd(l.mcap_usd)}</span>
                </span>
                <span className="w-24 shrink-0 whitespace-nowrap text-[11px] tnum" style={{ color: now != null && now <= 20 ? TONE_FILL.dump : CARD.dim }}>
                  {now != null ? `${now}% of high` : ""}
                </span>
                <span className="min-w-0 flex-1 truncate text-[12px]" style={{ color: d.tone }}>{d.text}</span>
                <span className="flex shrink-0 gap-1">
                  {l.graduated ? <Tag c={TONE_FILL.win}>MIGRATED</Tag> : null}
                  {l.bundled ? <Tag c={TONE_FILL.rug}>BUNDLED {l.block0_others_pct != null ? `${Math.round(l.block0_others_pct)}%` : ""}</Tag> : null}
                  {!l.settled ? <Tag c={CARD.dim}>UNDER 24H</Tag> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {open ? <LaunchChart l={open} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}

function Tag({ c, children }: { c: string; children: React.ReactNode }) {
  return <span className="silk border px-1 text-[8px] tracking-[0.1em]" style={{ color: c, borderColor: c }}>{children}</span>;
}

type Chart = { points: Array<[number, number]>; peak?: number; end?: number; reason?: string };

/** The launch's first day, as a pop-up: price as a multiple of the first trade, 0–24h, the dev's position beside it. */
function LaunchChart({ l, onClose }: { l: Launch; onClose: () => void }) {
  const [data, setData] = useState<Chart | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/launch/${l.mint}?t=${l.created}`)
      .then((r) => r.json())
      .then((j: Chart) => live && setData(j))
      .catch(() => live && setData({ points: [], reason: "chart didn't load" }));
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => {
      live = false;
      window.removeEventListener("keydown", esc);
    };
  }, [l, onClose]);

  const W = 520, H = 200;
  // The axis fits the coin's age: a 2h-old launch gets 2h, not a 24h axis with everything at the left edge.
  const span = Math.max(3600, Math.min(86400, (data?.points.at(-1)?.[0] ?? 3600) + 300));
  const D = span;
  const ticks = span > 6 * 3600 ? [0, 0.25, 0.5, 0.75, 1] : [0, 0.5, 1];
  const lab = (s: number) => (s >= 3600 ? `+${Math.round(s / 3600)}h` : `+${Math.round(s / 60)}m`);
  const pts = data?.points ?? [];
  const lo = Math.min(...pts.map((p) => p[1]), 1) * 0.9;
  const hi = Math.max(...pts.map((p) => p[1]), 1) * 1.1;
  const y = (v: number) => H - 14 - ((Math.log(v) - Math.log(lo)) / (Math.log(hi) - Math.log(lo))) * (H - 28);
  const x = (s: number) => (Math.max(0, Math.min(D, s)) / D) * W;
  const path = pts.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
  const d = devLine(l);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onClick={onClose}>
      <div className="w-full max-w-[600px] border-2 p-5" style={{ background: CARD.ground, borderColor: CARD.rule }} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[16px] font-semibold" style={{ color: CARD.ink }}>{name(l)} <span className="text-[12px] font-normal" style={{ color: CARD.dim }}>{l.name ?? ""}</span></p>
            <p className="text-[11px]" style={{ color: CARD.dim }}>launched {new Date(l.created * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC · {l.settled ? "its first day" : "so far"}</p>
          </div>
          <button onClick={onClose} className="text-[13px]" style={{ color: CARD.dim }} aria-label="close">✕</button>
        </div>
        {data === null ? (
          <p className="mt-6 text-[12px]" style={{ color: CARD.dim }}>reading the chart…</p>
        ) : pts.length < 2 ? (
          <p className="mt-6 text-[12px]" style={{ color: CARD.dim }}>{data.reason ?? "no chart for this launch"}</p>
        ) : (
          <svg viewBox={`0 0 ${W} ${H}`} className="mt-4 w-full" role="img" aria-label="price over the first day">
            <line x1={0} x2={W} y1={y(1)} y2={y(1)} stroke={CARD.dim} strokeDasharray="2 3" />
            <text x={W} y={y(1) - 3} textAnchor="end" fontSize="10" fill={CARD.dim}>first trade</text>
            {ticks.map((f) => (
              <text key={f} x={x(f * D)} y={H - 1} textAnchor={f === 0 ? "start" : f === 1 ? "end" : "middle"} fontSize="10" fill={CARD.dim}>
                {f === 0 ? "launch" : lab(f * D)}
              </text>
            ))}
            <path d={path} fill="none" stroke={CARD.ink} strokeWidth={1.5} />
          </svg>
        )}
        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat k="Peak" v={usd(l.ath_usd)} />
          <Stat k="Now" v={`${usd(l.mcap_usd)}${l.vs_ath != null ? ` · ${Math.round(l.vs_ath * 100)}%` : ""}`} />
          <Stat k="Best on day one" v={data?.peak ? `${data.peak >= 10 ? Math.round(data.peak) : data.peak.toFixed(1)}×` : "–"} />
          <Stat k="Migrated" v={l.graduated ? "yes" : "no"} />
        </div>
        <p className="mt-3 text-[13px]" style={{ color: d.tone }}>{d.text}{l.bundled ? ` · ${Math.round(l.block0_others_pct ?? 0)}% held by other wallets out of the creation block` : ""}</p>
        <Link href={`/coin/${l.mint}`} className="mt-3 inline-block text-[12px] underline" style={{ color: CARD.body }}>read this coin now →</Link>
      </div>
    </div>
  );
}

function Stat({ k, v }: { k: string; v: string }) {
  return (
    <div>
      <p className="text-[10px]" style={{ color: CARD.dim }}>{k}</p>
      <p className="text-[14px] font-semibold" style={{ color: CARD.ink }}>{v}</p>
    </div>
  );
}
