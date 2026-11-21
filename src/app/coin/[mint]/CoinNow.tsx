"use client";

import Link from "next/link";
import Explain from "./Explain";
import Term from "@/components/Term";
import { useEffect, useState } from "react";
import type { CoinNow as Now } from "@/lib/karma/coin-now";
import { insidersSection, type InsidersSection } from "@/lib/karma/insiders-section";
import type { SleuthChip } from "@/lib/karma/sleuth-attributions";
import { useLoading } from "./loading-dock";

/**
 * The coin, now (lib/karma/coin-now.ts): the bins a trader needs once the launch is history. Age and stage; which
 * insider groups still hold; who holds it now, when they got in and at what market cap, and their last day; the
 * last day's big moves and the wallets that drove them; identical-amount buy groups; whether the buying is broad.
 * Loaded after the page: the trade read takes a while on a busy coin.
 */

const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;
const usd = (n: number | null | undefined) =>
  n == null ? "–" : n >= 1e6 ? `$${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${Math.round(n)}`;
const dur = (s: number | null) =>
  s == null ? "–" : s < 3600 ? `${Math.max(1, Math.round(s / 60))}m` : s < 86400 ? `${Math.round(s / 3600)}h` : `${Math.round(s / 86400)}d`;
const hhmm = (t: number) => new Date(t * 1000).toISOString().slice(11, 16);
/** An amount in the coin's own quote: SOL on Solana, the native coin on EVM (ETH needs more decimals than SOL). */
const amount = (n: number, unit: string) =>
  unit === "SOL" ? `${n >= 10 ? Math.round(n) : n.toFixed(1)} SOL` : `${n >= 10 ? Math.round(n) : n >= 1 ? n.toFixed(1) : n.toFixed(3)} ${unit}`;
const GRADE_TONE: Record<string, string> = { S: "text-emerald-400", A: "text-green-400", B: "text-lime-400", C: "text-amber-400", D: "text-orange-400", F: "text-red-400" };

/** A named source's allegation. Kept off the amber insider tags, which are Karma's own read. */
function SleuthTag({ s }: { s: SleuthChip }) {
  return (
    <a href={s.source_url} target="_blank" rel="noopener noreferrer" className="ml-1 text-[10px] text-amber-400 underline decoration-dotted" title={`${s.confidence} confidence. Not a confirmed wallet and not part of the grade.`}>
      {s.source} alleges {s.label} · {s.confidence} · not confirmed
    </a>
  );
}

type NowBody =
  | (Now & { available: true; read_at?: number; insiders_section?: InsidersSection })
  | { available: false; insiders_section?: InsidersSection };

export default function CoinNow({ mint }: { mint: string }) {
  const [d, setD] = useState<NowBody | null>(null);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    const pull = () => {
      fetch(`/api/coin/${mint}/now`)
        .then((r) => r.json())
        .then((j: NowBody) => {
          if (!live) return;
          setD(j.available ? { ...j, read_at: Math.floor(Date.now() / 1000) } : j);
          const scanning = j.insiders_section?.state === "scanning" || (!j.available && !j.insiders_section);
          if (scanning && Date.now() - started < 180_000) timer = setTimeout(pull, 5000);
        })
        .catch(() => {
          if (!live) return;
          setD({ available: false, insiders_section: insidersSection({ state: "failed", reason: "the holder read didn't finish" }) });
        });
    };
    pull();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [mint]);

  useLoading("now", "the last day of trades, who holds it now", d === null);
  const section = d?.insiders_section ?? insidersSection({ state: d && !d.available ? "failed" : "scanning", reason: "the holder read didn't finish" });
  if (d === null)
    return (
      <>
        <Box title="THE COIN, NOW">
          <p className="animate-pulse text-xs text-zinc-400">reading the last day of trades and who holds it now… (the panel bottom-right shows what&apos;s left)</p>
        </Box>
        <InsidersBox section={insidersSection({ state: "scanning" })} />
      </>
    );
  if (!d.available) return <InsidersBox section={section} />;
  const dis = d.dissection;
  const unit = dis?.unit ?? "SOL";
  const sol = (n: number) => amount(n, unit);
  const g = (w: string) => d.graded[w];
  const who = (w: string) => {
    const x = g(w);
    return (
      <>
      <Link href={`/w/${w}`} className="hover:underline">
        {x?.handle ? `@${x.handle}` : short(w)}
        {x?.grade ? <span className={`ml-1 font-bold ${GRADE_TONE[x.grade] ?? ""}`}>{x.grade}</span> : null}
      </Link>
      {d.linked[w]?.length ? <span className="ml-1 text-[10px] text-amber-400">{d.linked[w].join(" · ")}</span> : null}
      {(d.sleuth?.[w] ?? []).map((s) => <SleuthTag key={s.source_url} s={s} />)}
      </>
    );
  };

  return (
    <>
      <Box title="THE COIN, NOW" aside={d.read_at ? `HOLDERS SCANNED ${dur(d.read_at - d.scanned_at)} AGO` : undefined}>
        <p className="text-sm text-zinc-100">
          <b>{dur(d.age_s)} old</b>
          {dis?.mcap_now ? <> · {usd(dis.mcap_now)} market cap</> : null}
          {dis?.change_24h != null ? <span className={dis.change_24h >= 0 ? "text-green-400" : "text-red-400"}> ({dis.change_24h >= 0 ? "+" : ""}{Math.round(dis.change_24h * 100)}% over the trades read)</span> : null}
          {d.holders_n ? <> · {d.holders_n.toLocaleString()} holders</> : null}
        </p>
        {dis ? (
          <p className="mt-1 text-xs text-zinc-400">
            {dis.flow.buyers} wallets bought
            {dis.flow.voices != null && dis.flow.voices < dis.flow.buyers ? (
              <> ({dis.flow.voices} separate buyers: {dis.flow.twin_pairs === 1 ? "one pair" : `${dis.flow.twin_pairs} pairs`} of <Term k="TWIN WALLETS">twin wallets</Term> counted once)</>
            ) : null}
            , {dis.flow.sellers} sold ({sol(dis.flow.buy_sol)} in, {sol(dis.flow.sell_sol)} out) since {hhmm(dis.from)} UTC.{" "}
            {dis.flow.top5_buy_share >= 0.5 ? (
              <span className="text-amber-400">The top 5 buyers did {Math.round(dis.flow.top5_buy_share * 100)}% of the buying: a few wallets, not a crowd.</span>
            ) : (
              <span>The top 5 buyers did {Math.round(dis.flow.top5_buy_share * 100)}% of the buying: broad.</span>
            )}{" "}
            {dis.flow.new_holders} wallets only bought.
            {dis.source === "geckoterminal" && dis.full_from && !dis.complete ? (
              <span className="text-zinc-600"> Busy coin: every trade since {hhmm(dis.full_from)} UTC, only the bigger ones ($50 and up) before that.</span>
            ) : !dis.complete ? <span className="text-zinc-600"> Busy coin: read back to {hhmm(dis.from)} UTC.</span> : null}
          </p>
        ) : null}
      </Box>

      {d.timeline?.rows.length ? <HowItAged t={d.timeline} /> : null}

      <InsidersBox section={d.insiders_section ?? insidersSection({ state: "ready", groups: d.insiders })} />

      <Box title="WHO HOLDS IT NOW" aside={`TOP ${d.holders.length} · WHEN THEY GOT IN · THEIR LAST DAY`}>
        {/* Phones: one two-line row per holder, every column visible without scrolling sideways. */}
        <ul className="text-xs tnum sm:hidden">
          {d.holders.map((h) => {
            const net = h.day ? h.day.buy_sol - h.day.sell_sol : 0;
            return (
              <li key={h.wallet} className="border-t border-white/10 py-1.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0">
                    <Link href={`/w/${h.wallet}`} className="text-zinc-100 hover:underline">{h.handle ? `@${h.handle}` : short(h.wallet)}</Link>
                    {h.links.length ? <span className="ml-1 text-[10px] text-amber-400">{h.links.join(" · ")}</span> : null}
                    {(h.sleuth ?? []).map((s) => <SleuthTag key={s.source_url} s={s} />)}
                  </span>
                  <span className="shrink-0 text-zinc-100">{h.pct.toFixed(2)}%</span>
                </div>
                <div className="mt-0.5 text-[11px] text-zinc-400">
                  {h.in_after_s != null ? `${dur(h.in_after_s)} in` : "–"}{h.via === "transfer" ? <span className="text-amber-400"> · sent in</span> : null}
                  {h.entry_mcap ? ` · ≈${usd(h.entry_mcap)}` : ""}
                  {" · "}
                  <span className={!h.day ? "text-zinc-600" : net < -0.5 ? "text-red-400" : net > 0.5 ? "text-green-400" : "text-zinc-400"}>
                    {!h.day ? "quiet" : net < -0.5 ? `sold ${sol(h.day.sell_sol - h.day.buy_sol)}` : net > 0.5 ? `added ${sol(net)}` : "traded flat"}
                  </span>
                  {h.day?.paid_by ? <span className="text-amber-400"> · <Term k="PAID BY">paid by</Term> <Link href={`/w/${h.day.paid_by}`} className="hover:underline">{short(h.day.paid_by)}</Link></span> : null}
                  {" · "}
                  <span className={h.verdict === "bad" ? "text-red-400" : h.verdict === "good" ? "text-green-400" : "text-zinc-500"}>{h.tags.slice(0, 2).join(" · ") || "no record"}</span>
                </div>
              </li>
            );
          })}
        </ul>
        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full min-w-[620px] text-xs tnum">
            <thead>
              <tr className="silk text-left text-[9px] tracking-[0.08em] text-zinc-500">
                <th className="py-1 font-normal">HOLDER</th>
                <th className="text-right font-normal">HOLDS</th>
                <th className="pl-3 text-right font-normal">GOT IN</th>
                <th className="pl-3 text-right font-normal">AT</th>
                <th className="pl-3 text-right font-normal">LAST DAY</th>
                <th className="pl-3 font-normal">KARMA</th>
              </tr>
            </thead>
            <tbody>
              {d.holders.map((h) => {
                const net = h.day ? h.day.buy_sol - h.day.sell_sol : 0;
                return (
                  <tr key={h.wallet} className="border-t border-white/10 align-top">
                    <td className="py-1.5 pr-2">
                      <Link href={`/w/${h.wallet}`} className="text-zinc-100 hover:underline">{h.handle ? `@${h.handle}` : short(h.wallet)}</Link>
                      {h.links.length ? <span className="ml-1 text-[10px] text-amber-400">{h.links.join(" · ")}</span> : null}
                      {(h.sleuth ?? []).map((s) => <SleuthTag key={s.source_url} s={s} />)}
                    </td>
                    <td className="text-right text-zinc-100">{h.pct.toFixed(2)}%</td>
                    <td className="pl-3 text-right text-zinc-400">{h.in_after_s != null ? `${dur(h.in_after_s)} in` : "–"}{h.via === "transfer" ? <span className="text-amber-400"> · sent in</span> : null}</td>
                    <td className="pl-3 text-right text-zinc-400">{h.entry_mcap ? `≈${usd(h.entry_mcap)}` : "–"}</td>
                    <td className={`pl-3 text-right ${!h.day ? "text-zinc-600" : net < -0.5 ? "text-red-400" : net > 0.5 ? "text-green-400" : "text-zinc-400"}`}>
                      {!h.day ? "quiet" : net < -0.5 ? `sold ${sol(h.day.sell_sol - h.day.buy_sol)}` : net > 0.5 ? `added ${sol(net)}` : "traded flat"}
                      {h.day?.paid_by ? <span className="text-amber-400"> · <Term k="PAID BY">paid by</Term> <Link href={`/w/${h.day.paid_by}`} className="hover:underline">{short(h.day.paid_by)}</Link></span> : null}
                    </td>
                    <td className={`pl-3 ${h.verdict === "bad" ? "text-red-400" : h.verdict === "good" ? "text-green-400" : "text-zinc-500"}`}>{h.tags.slice(0, 2).join(" · ") || "no record"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] text-zinc-600">
          Got in: time after launch of their first buy or transfer in. At: the market cap then (≈, from candles). Last day: what they did in the trades read.
          {d.holders.some((h) => h.sleuth?.length) ? " A line that names a source is that source's allegation. It is not a confirmed wallet and it is not part of the grade." : ""}
        </p>
      </Box>

      {dis && dis.moves.length ? (
        <Box title="THE MOVES · WHO DROVE THEM" aside={`SWINGS OF 20%+ INSIDE AN HOUR · SINCE ${hhmm(dis.from)} UTC`}>
          <ul className="space-y-3 text-sm">
            {dis.moves.map((m) => (
              <li key={m.from}>
                <p className={m.kind === "dip" ? "text-red-400" : "text-green-400"}>
                  {m.kind === "dip" ? "▼ dip" : "▲ pump"} {m.change >= 0 ? "+" : ""}{Math.round(m.change * 100)}% · {hhmm(m.from)}–{hhmm(m.to)} UTC · {usd(m.mcap_from)} → {usd(m.mcap_to)}
                </p>
                <p className="text-xs text-zinc-300">
                  {sol(m.volume_sol)} {m.kind === "dip" ? "sold" : "bought"} in the move.{" "}
                  {m.top_share >= 0.4 ? (
                    <span className="text-amber-400">One wallet did {Math.round(m.top_share * 100)}% of it: </span>
                  ) : (
                    <span className="text-zinc-500">Spread out, the biggest wallet did {Math.round(m.top_share * 100)}%: </span>
                  )}
                </p>
                <ul className="mt-0.5 space-y-0.5 text-xs text-zinc-400">
                  {m.actors.slice(0, 4).map((a) => (
                    <li key={a.wallet}>
                      {who(a.wallet)} {m.kind === "dip" ? "sold" : "bought"} {sol(a.sol)}
                      {a.pct_supply ? ` (${a.pct_supply.toFixed(2)}% of supply)` : ""}
                      {a.sig ? (
                        <a href={`https://solscan.io/tx/${a.sig}`} target="_blank" rel="noopener noreferrer" className="ml-1 underline decoration-dotted">tx</a>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </Box>
      ) : dis ? (
        <Box title="THE MOVES · WHO DROVE THEM">
          <p className="text-xs text-zinc-500">No swing of 20% or more inside an hour since {hhmm(dis.from)} UTC.</p>
        </Box>
      ) : null}

      {dis && dis.clusters.length ? (
        <Box title="⚑ IDENTICAL BUYS" tone="warn" aside="SAME ODD AMOUNT, DIFFERENT WALLETS, MINUTES APART">
          <ul className="space-y-1.5 text-sm">
            {dis.clusters.map((c) => (
              <li key={`${c.sol}${c.first}`}>
                <p className="text-zinc-100">
                  <b>{c.wallets.length} wallets</b> bought exactly {c.sol} {unit} each within {dur(c.last - c.first)} at {hhmm(c.first)} UTC
                  {c.pct_supply != null ? ` · ${c.pct_supply.toFixed(2)}% of supply` : ""}
                  {c.still_pct != null ? <span className={c.still_pct > 0 ? "text-amber-400" : "text-zinc-500"}> · {c.still_pct > 0 ? `still ${c.still_pct.toFixed(2)}%` : "since sold"}</span> : null}
                </p>
                <p className="text-xs text-zinc-500">
                  {c.wallets.slice(0, 8).map((w, i) => (
                    <span key={w}>{i ? ", " : ""}{who(w)}</span>
                  ))}
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-zinc-600">Round amounts (0.1, 0.5, 1 SOL) are app presets and don&apos;t count. A group shows itself in an odd amount repeated exactly.</p>
        </Box>
      ) : null}
    </>
  );
}

const pctMove = (x: number | null) => (x == null ? "–" : `${x >= 0 ? "+" : ""}${Math.round(x * 100)}%`);
const moveTone = (x: number | null) => (x == null ? "text-zinc-600" : x >= 0.1 ? "text-green-400" : x <= -0.1 ? "text-red-400" : "text-zinc-400");

/**
 * HOW IT AGED: one row per rung of the coin's clock, widening with age (hourly to 6h, 6-hourly to a day, daily to
 * a week, weekly to a month). Price from pump.fun's own candles; the holder book only where Karma took a snapshot.
 */
function HowItAged({ t }: { t: NonNullable<Now["timeline"]> }) {
  const book = (b: (typeof t.rows)[number]["book"]) =>
    b ? (
      <>
        {b.holders != null ? `${b.holders.toLocaleString()} holders · ` : ""}top 10 {b.top10.toFixed(0)}% ·{" "}
        <span className={b.bad >= 5 ? "text-red-400" : "text-zinc-400"}>{b.bad.toFixed(1)}% bad</span> ·{" "}
        <span className={b.good >= 5 ? "text-green-400" : "text-zinc-400"}>{b.good.toFixed(1)}% good record</span>
      </>
    ) : (
      <span className="text-zinc-600">book not recorded</span>
    );
  return (
    <Box title="HOW IT AGED" aside="HOURLY TO 6H · 6-HOURLY TO A DAY · DAILY TO A WEEK · WEEKLY TO A MONTH">
      <ul className="text-xs tnum">
        {t.rows.map((r) => (
          <li key={r.label} className="grid grid-cols-[3rem_1fr] gap-x-2 border-t border-white/10 py-1.5 sm:grid-cols-[3rem_5rem_4rem_13rem_1fr]">
            <span className="silk text-[10px] tracking-[0.08em] text-zinc-500">{r.label}</span>
            <span className="text-zinc-100 sm:contents">
              <span className="sm:text-right">{usd(r.mcap)}</span>
              <span className={`ml-2 sm:ml-0 sm:text-right ${moveTone(r.change)}`}>{pctMove(r.change)}</span>
              <span className="ml-2 text-zinc-500 sm:ml-0 sm:pl-3">high {usd(r.high)} · vol {usd(r.volume_usd)}</span>
            </span>
            <span className="col-start-2 text-[11px] text-zinc-400 sm:col-start-auto sm:pl-3 sm:text-xs">{book(r.book)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-zinc-600">
        Market cap at each mark from the coin&apos;s USD price, bonding curve and pool as one (pump.fun&apos;s candles, or GeckoTerminal&apos;s while pump.fun is closed to Karma); move is since the mark before, high and volume
        in between. Holders: the book Karma snapshotted nearest that mark, judged with what Karma knows today
        {t.first_book ? `; Karma's first book is from ${dur(t.first_book - t.launch_t)} after launch` : "; no book stored yet"}.
      </p>
    </Box>
  );
}

function InsidersBox({ section }: { section: InsidersSection }) {
  return (
    <Box title="INSIDERS STILL IN" aside={section.state === "ready" ? "WHAT THEY HOLD TODAY" : undefined}>
      {section.line ? <p className="text-sm text-zinc-400">{section.line}</p> : null}
      {section.groups.length ? (
        <ul className={`space-y-1 text-sm ${section.line ? "mt-2" : ""}`}>
          {section.groups.map((x) => (
            <li key={x.label} className="flex flex-wrap items-baseline gap-x-2">
              <span className={`w-16 shrink-0 text-right font-bold tnum ${x.pct >= 5 ? "text-red-400" : x.pct >= 1 ? "text-amber-400" : "text-zinc-400"}`}>{x.pct.toFixed(1)}%</span>
              <span className="text-zinc-100">{x.label}</span>
              <span className="text-xs text-zinc-500">{x.wallets ? `${x.wallets} still in the top holders` : "none left in the top holders"} · {x.note}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </Box>
  );
}

function Box({ title, aside, tone, children }: { title: string; aside?: string; tone?: "warn"; children: React.ReactNode }) {
  return (
    <div className={`border-b border-white/15 px-6 py-3.5 ${tone === "warn" ? "border-l-4 border-l-amber-500" : ""}`}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className={`silk text-[10px] tracking-[0.1em] ${tone === "warn" ? "text-amber-400" : "text-zinc-500"}`}>{title}</p>
        {aside ? <span className="silk text-right text-[9px] tracking-[0.08em] text-zinc-500">{aside}</span> : null}
      </div>
      <Explain title={title} />
      {children}
    </div>
  );
}
