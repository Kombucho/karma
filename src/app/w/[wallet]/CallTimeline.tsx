"use client";

import { useState } from "react";
import type { TokenReceipt } from "@/lib/karma/data";
import { CARD, TONE_FILL } from "@/lib/karma/cards/palette";

/**
 * When the caller got out, against when you got in. One row per call, newest first.
 *
 * The first hour, minute by minute: 10 min before the call to 60 min after. That's where calls are traded and where
 * "sold into you" is decided. Each block is one minute, shaded by the price against the call price, from the stored
 * 1m path (path_1m, engine/first-hour.ts). Calls without a path fall back to the 1h price, drawn faint. The 24h
 * outcome stays in words on the right. The caller's first buy and the trade that took half their bag out come from
 * their own trades (caller_exit, engine/exit.ts). Nothing here is fetched.
 */

type Row = TokenReceipt & { market_price_at_entry?: number | null; price_6h?: number | null; logo_url?: string | null; path_1m?: Array<number | null> };

const FROM = -600;
const TO = 3600;
const CELLS = (TO - FROM) / 60;

/** Seconds from the call → % across the track. Linear: every minute gets the same width. */
const x = (sec: number) => Math.max(0, Math.min(100, ((sec - FROM) / (TO - FROM)) * 100));

/** Price vs the call price s seconds from the call: the minute path when stored, else 1 at the call, 1h price after. */
function ratioAt(t: Row, s: number): number | null {
  if (t.path_1m && s >= FROM && s <= TO) return t.path_1m[Math.round((s - FROM) / 60)] ?? null;
  const e = t.market_price_at_entry ?? t.entry_price;
  if (!e || s < 0) return null;
  const pts: Array<[number, number | null | undefined]> = [
    [0, e],
    [3600, t.price_1h],
    [21600, t.price_6h],
    [86400, t.price_24h],
  ];
  const known = pts.filter((p): p is [number, number] => typeof p[1] === "number" && p[1] > 0);
  for (let i = 1; i < known.length; i++) {
    const [s0, v0] = known[i - 1];
    const [s1, v1] = known[i];
    if (s <= s1) return Math.exp(Math.log(v0) + ((s - s0) / (s1 - s0)) * (Math.log(v1) - Math.log(v0))) / e;
  }
  return known.length ? known[known.length - 1][1] / e : null;
}

const quiet = (t: Row) =>
  t.label !== "WIN" && t.price_1h != null && t.price_1h === t.price_24h && (t.copy_peak_multiple ?? 1) < 1.05;

/** Follower's position: green at 2×, light when up, grey around flat, dark when down, hatched when dead. */
function shade(r: number | null): { bg: string; dead?: boolean } {
  if (r === null) return { bg: "transparent" };
  if (r >= 2) return { bg: PRICE.x2 };
  if (r >= 1.2) return { bg: PRICE.up };
  if (r >= 0.9) return { bg: PRICE.flat };
  if (r >= 0.5) return { bg: PRICE.down };
  if (r >= 0.2) return { bg: PRICE.deep };
  return { bg: "#2a2420", dead: true };
}

/**
 * Your position from the call, one hue per step so no two read alike on the dark ground:
 * green 2×+, pale green up, grey flat, amber down, rust down half or more, red hatching dead.
 */
const PRICE = { x2: TONE_FILL.win, up: "#b9d48c", flat: "#8a8478", down: "#d08a3c", deep: "#8e3f24" } as const;

/** Caller exit markers. Took profit is ink white so it never reads as a 2× block; a loss is hollow. */
const EXIT_COLOR: Record<string, string> = {
  sold_into: TONE_FILL.dump,
  out_first: TONE_FILL.rug,
  took_profit: CARD.ink,
  rode: "transparent",
};

function dur(s: number): string {
  const a = Math.abs(s);
  const t = a < 60 ? `${Math.round(a)}s` : a < 3600 ? `${Math.round(a / 60)}m` : a < 86400 ? `${(a / 3600).toFixed(a < 36000 ? 1 : 0)}h` : `${Math.round(a / 86400)}d`;
  return s < 0 ? `${t} before` : `+${t}`;
}
const signed = (r: number) => `${r >= 0 ? "+" : "−"}${Math.abs(Math.round(r * 100))}%`;
const times = (r: number) => `${r >= 10 ? Math.round(r) : r.toFixed(1)}×`;

/** The right-hand verdict for one call, in counts and minutes. */
function verdict(t: Row): { head: string; tone: string; sub: string } {
  const ex = t.caller_exit;
  // A trader's coin: what copying their buy and their sell did. A caller's: what holding a day did.
  const day = t.trade_copy != null
    ? `Copy in and out: ${signed(t.trade_copy - 1)}`
    : t.copy_return_24h != null ? `Followers a day later: ${signed(t.copy_return_24h)}` : "";
  if (t.status !== "scored") return { head: "Still open", tone: CARD.dim, sub: "Settles 24h after the call" };
  const died = t.max_drop_from_peak_24h != null && t.max_drop_from_peak_24h <= -0.8;
  if (!ex && t.linked_exit?.half_out_s != null) return { head: `Sold into you ${dur(t.linked_exit.half_out_s)}, from a linked wallet`, tone: TONE_FILL.dump, sub: day };
  if (!ex) {
    const word = t.label === "DUMP" ? "Sold into you" : died ? "Died" : quiet(t) ? "Went quiet" : t.label === "WIN" ? "Hit 2×" : t.label === "LOSS" ? "Lost" : "Held";
    return { head: `${word} · read from their position`, tone: t.label === "DUMP" ? TONE_FILL.dump : CARD.muted, sub: day };
  }
  const at = ex.half_out_s;
  const px = ex.sell_vs_buy != null ? `, ${times(ex.sell_vs_buy)}` : "";
  const lx = t.linked_exit;
  if (ex.act !== "sold_into" && lx?.half_out_s != null) return { head: `Sold into you ${dur(lx.half_out_s)}, from a linked wallet`, tone: TONE_FILL.dump, sub: day };
  if (ex.act === "sold_into" && at != null) return { head: `Sold into you ${dur(at)}${px}`, tone: TONE_FILL.dump, sub: day };
  if (ex.act === "out_first" && at != null) return { head: `Out ${dur(at)}, no window for you`, tone: TONE_FILL.rug, sub: day };
  if (ex.act === "took_profit" && at != null) return { head: `Took profit ${dur(at)}${px}`, tone: CARD.ink, sub: day };
  if (died) return { head: "Rode it down with you", tone: CARD.muted, sub: day };
  if (at != null) return { head: `Sold at a loss ${dur(at)}${px}`, tone: CARD.muted, sub: day };
  return { head: quiet(t) ? "Went quiet, still holding" : "Still holding", tone: CARD.muted, sub: day };
}

export default function CallTimeline({ tokens }: { tokens: Row[] }) {
  // One row per coin (settled beats open), newest first. Open calls are counted, not drawn: nothing to time yet.
  const byMint = new Map<string, Row>();
  for (const t of tokens) {
    if (!t.entry_time) continue;
    const prev = byMint.get(t.mint);
    if (!prev || (t.status === "scored" && prev.status !== "scored")) byMint.set(t.mint, t);
  }
  const all0 = [...byMint.values()].sort((a, b) => (b.entry_time ?? 0) - (a.entry_time ?? 0));
  const rows = all0.filter((t) => t.status === "scored");
  const openCalls = all0.length - rows.length;
  const [all, setAll] = useState(false);
  const [sel, setSel] = useState<string | null>(rows[0]?.mint ?? null);
  if (!rows.length) return null;
  const shown = all ? rows : rows.slice(0, 12);
  const pick = rows.find((t) => t.mint === sel) ?? rows[0];

  const timed = rows.filter((t) => t.status === "scored" && t.caller_exit);
  const sold = timed.filter((t) => t.caller_exit!.act === "sold_into");
  const med = sold.map((t) => t.caller_exit!.half_out_s!).sort((a, b) => a - b)[sold.length >> 1];
  const trader = rows.some((t) => t.trade_copy != null);
  const headline = !timed.length
    ? "When they got out, against when you got in"
    : trader
      ? sold.length
        ? `Flipped into their copiers on ${sold.length} of ${timed.length} buys, a median ${dur(med).replace("+", "")} after buying`
        : `Never flipped into their copiers on ${timed.length} buys`
      : sold.length
        ? `Sold into followers on ${sold.length} of ${timed.length} timed calls, a median ${dur(med).replace("+", "")} after posting`
        : `Never sold into followers on ${timed.length} timed calls`;

  return (
    <section className="border-b-2 px-6 py-5" style={{ borderColor: CARD.rule, background: CARD.ground }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <p className="silk text-[10px] tracking-[0.1em] text-zinc-500">CALL TIMELINE</p>
          <h3 className="mt-1 text-[15px] font-semibold" style={{ color: CARD.ink }}>{headline}</h3>
          <p className="text-[12px]" style={{ color: CARD.dim }}>
            Their buy and their exit, timed from their own trades, against the price you got at the call.
            {openCalls ? ` ${openCalls} more ${openCalls === 1 ? "call is" : "calls are"} still open and settle 24h after the call.` : ""}
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div className="min-w-0 overflow-x-auto">
          <div className="sm:min-w-[620px]">
            {/* Axis */}
            <div className="relative ml-[86px] h-5 text-[10px] sm:mr-[200px]" style={{ color: CARD.dim }}>
              {[[-600, "−10m"], [0, "call"], [300, "+5m"], [600, "+10m"], [900, "+15m"], [1800, "+30m"], [2700, "+45m"], [3600, "+60m"]].map(([s, l]) => (
                <span key={l as string} className={`absolute whitespace-nowrap ${s === 3600 ? "-translate-x-full" : "-translate-x-1/2"} ${[-600, 300, 900, 2700].includes(s as number) ? "hidden sm:inline" : ""}`} style={{ left: `${x(s as number)}%`, color: s === 0 ? CARD.ink : undefined }}>
                  {l}
                </span>
              ))}
            </div>
            <div className="relative">
              {/* The call line, through every row */}
              <div className="pointer-events-none absolute inset-y-0 ml-[86px] hidden sm:mr-[200px] sm:block" style={{ left: 0, right: 0 }}>
                <div className="absolute inset-y-0 border-l border-dashed" style={{ left: `${x(0)}%`, borderColor: CARD.dim }} />
              </div>
              {shown.map((t) => {
                const v = verdict(t);
                const ex = t.caller_exit;
                const open = t.status !== "scored";
                const q = !open && quiet(t);
                return (
                  <button
                    key={t.mint}
                    onClick={() => setSel(t.mint)}
                    className="flex w-full flex-wrap items-center gap-0 py-[3px] text-left sm:flex-nowrap"
                    style={{ background: t.mint === pick.mint ? CARD.well : undefined }}
                  >
                    <span className="w-[86px] shrink-0 truncate pr-2 text-[12px]" style={{ color: CARD.body }}>
                      {t.symbol ? `$${t.symbol}` : `${t.mint.slice(0, 4)}…`}
                    </span>
                    <span className="relative h-6 flex-1">
                      {Array.from({ length: CELLS }, (_, c) => {
                        const p0 = (c / CELLS) * 100;
                        const mid = FROM + c * 60 + 30;
                        const coarse = !t.path_1m;
                        const r = ratioAt(t, mid);
                        // Before the call: drawn only when the minute path shows where the price was.
                        const s = open || (coarse && mid < 0) ? null : q && coarse ? null : shade(r);
                        const pending = open || (mid < 0 && (coarse || r === null));
                        return (
                          <span
                            key={c}
                            className="absolute inset-y-0"
                            style={{
                              left: `calc(${p0}% + 0.5px)`,
                              width: `calc(${100 / CELLS}% - 1px)`,
                              background: q && coarse && !pending ? "#2a2823" : s?.bg ?? "transparent",
                              opacity: coarse ? 0.55 : mid < 0 ? 0.75 : 1,
                              border: pending || (q && coarse) ? `1px dashed ${CARD.rule}` : undefined,
                              backgroundImage: s?.dead ? `repeating-linear-gradient(135deg, transparent 0 3px, ${TONE_FILL.dump}88 3px 5px)` : undefined,
                            }}
                          />
                        );
                      })}
                      {ex?.first_buy_s != null ? (
                        <span
                          title={`bought ${dur(ex.first_buy_s)} the call`}
                          className="absolute top-0 h-6 w-[2px]"
                          style={{ left: `${x(ex.first_buy_s)}%`, background: CARD.ink }}
                        />
                      ) : null}
                      {ex?.half_out_s != null ? (
                        ex.half_out_s > TO ? (
                          <span title={`half their bag out ${dur(ex.half_out_s)}`} className="absolute right-0 top-1/2 -translate-y-1/2 text-[10px] font-bold" style={{ color: ex.act === "rode" ? CARD.muted : EXIT_COLOR[ex.act] ?? CARD.muted }}>
                            →
                          </span>
                        ) : (
                          <span
                            title={`half their bag out ${dur(ex.half_out_s)}`}
                            className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border"
                            style={{ left: `${x(ex.half_out_s)}%`, background: EXIT_COLOR[ex.act] ?? CARD.muted, borderColor: ex.act === "rode" ? CARD.ink : CARD.ground, borderWidth: ex.act === "rode" ? 2 : 1 }}
                          />
                        )
                      ) : null}
                    </span>
                    <span className="w-full shrink-0 pb-1 pl-[86px] leading-tight sm:w-[200px] sm:pb-0 sm:pl-3">
                      <span className="block truncate text-[12px] font-medium" style={{ color: v.tone }}>{v.head}</span>
                      <span className="block truncate text-[11px]" style={{ color: CARD.dim }}>{v.sub}</span>
                    </span>
                  </button>
                );
              })}
            </div>
            {rows.length > shown.length ? (
              <button onClick={() => setAll(true)} className="mt-2 text-[11px] underline" style={{ color: CARD.dim }}>
                show all {rows.length} settled calls
              </button>
            ) : null}
          </div>
        </div>

        {pick ? <Detail t={pick} /> : null}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]" style={{ color: CARD.dim }}>
        <span>You, from the call:</span>
        {[[PRICE.x2, "2×+"], [PRICE.up, "up"], [PRICE.flat, "flat"], [PRICE.down, "down"], [PRICE.deep, "down 50%+"]].map(([c, l]) => (
          <span key={l} className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5" style={{ background: c }} />{l}</span>
        ))}
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5" style={{ background: "#2a2420", backgroundImage: `repeating-linear-gradient(135deg, transparent 0 2px, ${TONE_FILL.dump}88 2px 4px)` }} />dead</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 border border-dashed" style={{ borderColor: CARD.dim }} />quiet or open</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-[2px]" style={{ background: CARD.ink }} />their buy</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: TONE_FILL.dump }} />half out, sold into you</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: CARD.ink }} />took profit later</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2.5 w-2.5 rounded-full border-2" style={{ borderColor: CARD.ink }} />out at a loss</span>
        <span className="flex items-center gap-1"><span className="text-[11px] font-bold">→</span>half out after the first hour</span>
        {shown.some((t) => !t.path_1m) ? <span>faint rows: minute prices not loaded yet, drawn from the 1h price</span> : null}
      </div>
    </section>
  );
}

/** One call up close: the price path against your entry, and the caller's buy and exit on it. */
function Detail({ t }: { t: Row }) {
  const ex = t.caller_exit;
  const W = 240, H = 120;
  const pts = Array.from({ length: CELLS + 1 }, (_, i) => FROM + i * 60).map((s) => [s, ratioAt(t, s)] as const).filter((p): p is readonly [number, number] => p[1] !== null);
  const peak = t.copy_peak_multiple ?? 1;
  const top = Math.max(1.2, peak, ...pts.map((p) => p[1])) * 1.1;
  const floor = Math.min(0.8, ...pts.map((p) => p[1])) * 0.85;
  const y = (r: number) => H - 8 - ((Math.log(Math.max(r, floor)) - Math.log(floor)) / (Math.log(top) - Math.log(floor))) * (H - 16);
  const px = (s: number) => (x(s) / 100) * W;
  const path = pts.map((p, i) => `${i ? "L" : "M"}${px(p[0]).toFixed(1)},${y(p[1]).toFixed(1)}`).join(" ");
  // Where the price was 10 min before the call: a big run-up means the call came after the move.
  const pre = t.path_1m?.[0] ?? null;
  const stat = (k: string, v: string) => (
    <div>
      <p className="text-[10px]" style={{ color: CARD.dim }}>{k}</p>
      <p className="text-[14px] font-semibold" style={{ color: CARD.ink }}>{v}</p>
    </div>
  );
  return (
    <aside className="border-t-2 pt-4 lg:border-l-2 lg:border-t-0 lg:pl-5 lg:pt-0" style={{ borderColor: CARD.rule }}>
      <p className="text-[14px] font-semibold" style={{ color: CARD.ink }}>{t.symbol ? `$${t.symbol}` : `${t.mint.slice(0, 6)}…`}</p>
      <p className="text-[11px]" style={{ color: CARD.dim }}>
        called {t.entry_time ? new Date(t.entry_time * 1000).toISOString().slice(0, 16).replace("T", " ") : "–"} UTC
      </p>
      {t.status === "scored" && pts.length > 1 ? (
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label="price against your entry">
          <line x1={0} x2={W} y1={y(1)} y2={y(1)} stroke={CARD.dim} strokeDasharray="2 3" />
          <text x={W} y={y(1) + 10} textAnchor="end" fontSize="9" fill={CARD.dim}>your entry</text>
          <line x1={px(0)} x2={px(0)} y1={0} y2={H} stroke={CARD.rule} strokeDasharray="3 3" />
          <text x={W} y={H - 1} textAnchor="end" fontSize="9" fill={CARD.dim}>+60m</text>
          <text x={0} y={H - 1} fontSize="9" fill={CARD.dim}>−10m</text>
          {ex?.first_buy_s != null && ex.first_buy_s >= FROM && ex.first_buy_s <= TO ? (
            <line x1={px(ex.first_buy_s)} x2={px(ex.first_buy_s)} y1={14} y2={H - 12} stroke={CARD.ink} strokeWidth={1.5} />
          ) : null}
          {peak > 1.05 ? <text x={W} y={10} textAnchor="end" fontSize="9" fill={CARD.dim}>your best exit {times(peak)}</text> : null}
          <path d={path} fill="none" stroke={CARD.ink} strokeWidth={1.5} />
          {ex?.half_out_s != null && ex.half_out_s >= FROM && ex.half_out_s <= TO ? (
            <circle cx={px(ex.half_out_s)} cy={y(ratioAt(t, Math.max(0, ex.half_out_s)) ?? 1)} r={4} fill={ex.act === "rode" ? CARD.ground : EXIT_COLOR[ex.act] ?? CARD.muted} stroke={ex.act === "rode" ? CARD.ink : CARD.ground} strokeWidth={ex.act === "rode" ? 1.5 : 1} />
          ) : null}
        </svg>
      ) : (
        <p className="mt-3 text-[12px]" style={{ color: CARD.dim }}>{t.status === "scored" ? "No price path stored for this call." : "Still open: settles 24h after the call."}</p>
      )}
      <div className="mt-3 grid grid-cols-2 gap-3">
        {stat("Their buy", ex?.first_buy_s != null ? dur(ex.first_buy_s).replace(" before", " before the call") : "–")}
        {stat("Half their bag out", ex?.half_out_s != null ? dur(ex.half_out_s) : ex ? "never" : "–")}
        {stat("Sold at, vs their buy", ex?.sell_vs_buy != null ? times(ex.sell_vs_buy) : "–")}
        {stat("You, a day later", t.copy_return_24h != null ? signed(t.copy_return_24h) : "–")}
        {stat("Your best exit", t.copy_peak_multiple != null ? times(t.copy_peak_multiple) : "–")}
        {stat("10 min before the call", pre !== null ? (pre < 0.8 ? `already ran ${times(1 / pre)}` : pre > 1.25 ? `was ${times(pre)} higher` : "about the same") : "–")}
      </div>
      {t.linked_exit ? (
        <p className="mt-3 text-[12px] leading-snug" style={{ color: CARD.body }}>
          A <a href="/glossary#linked-wallet" className="underline">linked wallet</a>,{" "}
          <a href={`/w/${t.linked_exit.wallet}`} className="underline">{t.linked_exit.wallet.slice(0, 4)}…{t.linked_exit.wallet.slice(-4)}</a>, bought{" "}
          {t.linked_exit.first_buy_s != null ? dur(t.linked_exit.first_buy_s).replace(" before", " before the call") : "before the call"} and sold half of it{t.linked_exit.half_out_s != null ? ` at ${dur(t.linked_exit.half_out_s)}` : ""}
          {t.linked_exit.sell_vs_buy != null ? ` at ${times(t.linked_exit.sell_vs_buy)} its buy` : ""}. This caller{" "}
          {t.linked_exit.how === "sent" && t.linked_exit.sent_tx ? (
            <>sent it {t.linked_exit.sent_sol} SOL (<a href={`https://solscan.io/tx/${t.linked_exit.sent_tx}`} target="_blank" rel="noreferrer" className="underline">the transfer</a>)</>
          ) : (
            "gave it its first SOL"
          )}
          , so the sale counts as theirs.
        </p>
      ) : null}
    </aside>
  );
}
