import type { Metadata } from "next";
import Link from "next/link";
import { readCorpus } from "@/lib/karma/corpus";
import { terminalsHistory, terminalsSeed } from "@/lib/karma/data";
import { platformLabel, platformStats } from "@/lib/karma/platform-memory";
import { ROLE_WORD, coCrews } from "@/lib/karma/co-crews";

export const metadata: Metadata = {
  title: "The Proof — Karma",
  description:
    "Wallets that come back. Bundle crews that buy launch after launch together and dump in seconds, and callers' side wallets that sell into their own calls. Every claim links to the transaction on Solscan.",
};

/**
 * The Proof: what wallet memory found, shown only past an evidence bar, every piece linked to the chain.
 * Read from seed/proof.json (npm run proof); nothing here is hand-entered.
 */
interface CrewLaunch {
  mint: string;
  symbol: string | null;
  name?: string | null;
  at: number;
  slot: number | null;
  dev: string | null;
  wallets: Array<{ wallet: string; pct: number | null; exited_s: number | null; sig: string | null }>;
}
interface Crew { wallets: string[]; launches: CrewLaunch[]; devs: number; devs_in_crew?: string[]; avg_pct?: number; fast_exit_share: number }
interface Run { mint: string; symbol: string | null; call_at: number; buy_at: number; buy_sig: string; sell_sig: string; sol_in: number; sol_out: number }
interface Candidate { wallet: string; hits: number; of: number; sol_out: number; tier?: "seen" | "pattern" | "proven"; proof: { kind: "funded_by_caller" | "shared_tx" | null; sig: string | null }; runs: Run[] }
interface SideCaller { caller: string; handle: string | null; followers: number | null; grade: string | null; calls_read: number; candidates: Candidate[]; crews?: string[][] }
interface Purse { funder: string; wallets_seeded: number; launches: Array<{ mint: string; symbol: string | null; name?: string | null; at: number; slot: number | null; buyers: Array<{ wallet: string; sol: number | null }> }> }
interface Proof {
  generated_at: string;
  purses?: Purse[];
  thresholds: { crew_min_launches: number; crew_fast_exit: number; crew_min_pct?: number; purse_min_launches?: number; side_min_calls: number };
  crews: Crew[];
  side_wallets: SideCaller[];
}

function load(): Proof | null {
  try {
    return JSON.parse(readCorpus("seed", "proof.json"));
  } catch {
    return null;
  }
}

const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;
const day = (t: number) => new Date(t * 1000).toISOString().slice(0, 10);
const hm = (t: number) => new Date(t * 1000).toISOString().slice(11, 16);

function Acct({ w, label }: { w: string; label?: string }) {
  return (
    <a href={`https://solscan.io/account/${w}`} target="_blank" rel="noopener noreferrer" className="font-mono underline decoration-dotted underline-offset-2 hover:text-zinc-100">
      {label ?? short(w)}
    </a>
  );
}
function Tx({ sig, children }: { sig: string; children: React.ReactNode }) {
  return (
    <a href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2 hover:text-zinc-100">
      {children}
    </a>
  );
}

export default function ProofPage() {
  const p = load();
  if (!p)
    return (
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10">
        <p className="text-sm text-zinc-500">the proof is being rebuilt. check back shortly.</p>
      </main>
    );
  const crewWallets = p.crews.reduce((a, c) => a + c.wallets.length, 0);
  const crewLaunches = new Set(p.crews.flatMap((c) => c.launches.map((l) => l.mint))).size;

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10">
      <p className="silk text-[10px] tracking-[0.08em]">▶ THE PROOF — WALLETS THAT COME BACK</p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight">Same wallets, different coin.</h1>
      <p className="mt-2 text-sm text-zinc-400">
        one coin scan sees a cluster. karma remembers every wallet it has seen bundle a launch or work a call, so when
        the same wallets turn up again, it notices. everything below cleared an evidence bar, and every wallet, block and
        transaction opens on solscan. check it yourself. that&apos;s the point.
      </p>

      <section className="mt-6 ink-box px-4 py-4">
        <p className="silk mb-3 text-[10px] tracking-[0.08em]">1 · CREWS THAT TRAVEL</p>
        <div className="grid grid-cols-3 gap-px bg-foreground/10 text-center">
          <Big v={String(p.crews.length)} k="crews" />
          <Big v={String(crewWallets)} k="wallets in them" />
          <Big v={String(crewLaunches)} k="launches they bundled" />
        </div>
        <p className="mt-3 text-xs text-zinc-500">
          a crew is a set of wallets that bought the creation block of at least {p.thresholds.crew_min_launches} launches{" "}
          <b className="text-zinc-300">together</b>, took {p.thresholds.crew_min_pct ?? 3}%+ of supply on average, and was fully
          out within seconds on at least {Math.round(p.thresholds.crew_fast_exit * 100)}% of those buys. one wallet in many launches can be a public sniper
          bot. the same wallets arriving together, launch after launch, and cashing out before anyone else can, is not luck.
        </p>

        <div className="mt-4 space-y-4">
          {p.crews.slice(0, 12).map((c, i) => (
            <div key={c.wallets.join()} className="border-t border-foreground/15 pt-3">
              <p className="text-sm">
                <b className="text-red-400">Crew {i + 1}</b>
                <span className="text-zinc-400">
                  {" "}· {c.wallets.length} wallets · {c.launches.length} launches together · {c.devs} dev{c.devs === 1 ? "" : "s"} ·{" "}
                  {Math.round(c.fast_exit_share * 100)}% out within seconds
                </span>
              </p>
              {c.devs_in_crew?.length ? (
                <p className="mt-1 text-xs text-red-300">
                  {c.devs_in_crew.length === 1 ? "One of the devs is" : `${c.devs_in_crew.length} of the devs are`} in the crew: they take turns launching and
                  buying each other&apos;s creation blocks.
                </p>
              ) : null}
              <p className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-400">
                {c.wallets.map((w) => (
                  <Acct key={w} w={w} />
                ))}
              </p>
              <ul className="mt-2 space-y-1 text-xs text-zinc-400">
                {c.launches.slice(0, 8).map((l) => (
                  <li key={l.mint} className="flex flex-wrap items-baseline gap-x-2">
                    <CoinLink mint={l.mint} symbol={l.symbol} name={l.name} />
                    <span className="text-zinc-600">{day(l.at)}</span>
                    {l.slot ? (
                      <a href={`https://solscan.io/block/${l.slot}`} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2">
                        creation block
                      </a>
                    ) : null}
                    <span className="text-zinc-500">
                      {l.wallets.length} of the crew took {l.wallets.reduce((a, w) => a + (w.pct ?? 0), 0).toFixed(0)}%
                      {l.wallets.every((w) => w.exited_s !== null) ? `, all out in ≤${Math.max(...l.wallets.map((w) => w.exited_s ?? 0))}s` : ""}
                    </span>
                    {l.dev ? (
                      <span className={c.devs_in_crew?.includes(l.dev) ? "text-red-300" : "text-zinc-600"}>
                        dev <Acct w={l.dev} />
                        {c.devs_in_crew?.includes(l.dev) ? " (crew)" : ""}
                      </span>
                    ) : null}
                  </li>
                ))}
                {c.launches.length > 8 ? <li className="text-zinc-600">+ {c.launches.length - 8} more</li> : null}
              </ul>
            </div>
          ))}
        </div>
      </section>

      {p.purses?.length ? (
        <section className="mt-6 ink-box px-4 py-4">
          <p className="silk mb-3 text-[10px] tracking-[0.08em]">2 · THE PURSE BEHIND FRESH WALLETS</p>
          <p className="text-xs text-zinc-500">
            bundle tools can use brand-new wallets every launch, so the buyers never repeat. the wallet that funds them
            does. each of these first-funded 3+ different creation-block buyers across at least{" "}
            {p.thresholds.purse_min_launches ?? 3} launches (exchanges, bridges and public services filtered out).
          </p>
          <div className="mt-3 space-y-3">
            {p.purses.slice(0, 10).map((x) => (
              <div key={x.funder} className="border-t border-foreground/15 pt-2 text-xs text-zinc-400">
                <p className="text-sm">
                  <Acct w={x.funder} /> <span className="text-zinc-400">funded {x.wallets_seeded} bundle wallets across {x.launches.length} launches</span>
                </p>
                <ul className="mt-1 space-y-0.5">
                  {x.launches.slice(0, 6).map((l) => (
                    <li key={l.mint} className="flex flex-wrap items-baseline gap-x-2">
                      <CoinLink mint={l.mint} symbol={l.symbol} name={l.name} />
                      <span className="text-zinc-600">{day(l.at)}</span>
                      {l.slot ? (
                        <a href={`https://solscan.io/block/${l.slot}`} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2">
                          creation block
                        </a>
                      ) : null}
                      <span>
                        bought by {l.buyers.map((b, i) => (
                          <span key={b.wallet}>
                            {i ? ", " : ""}
                            <Acct w={b.wallet} />
                          </span>
                        ))}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="mt-6 ink-box px-4 py-4">
        <p className="silk mb-3 text-[10px] tracking-[0.08em]">{p.purses?.length ? "3" : "2"} · CALLERS&apos; OTHER HANDS</p>
        <p className="text-xs text-zinc-500">
          a side wallet buys a coin before its caller posts the call, then sells into the people the call brings in.
          evidence comes in layers. <b className="text-zinc-300">pattern</b>: the same wallet front-ran at least{" "}
          {p.thresholds.side_min_calls} of the caller&apos;s calls, spread over two weeks or more (a trader holding by luck
          gets there about once in a million). <b className="text-zinc-300">proven</b>: a pattern plus a hard link, the
          caller funded it or the two signed the same transaction. <b className="text-zinc-300">crew</b>: side wallets
          working the same calls together, named after the caller they work for. copy-trade bots that
          follow the caller&apos;s own buy by seconds, and bots that do this to every caller, are filtered out.
        </p>
        {p.side_wallets.length === 0 ? (
          <p className="mt-3 text-sm text-zinc-400">
            nothing has cleared the bar yet. the hunt runs over the graded callers; cases land here as they&apos;re proven.
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {p.side_wallets.map((c) => (
              <div key={c.caller} className="border-t border-foreground/15 pt-3">
                <p className="text-sm">
                  <Link href={`/w/${c.caller}`} className="font-bold hover:underline">
                    {c.handle ? `@${c.handle}` : short(c.caller)}
                  </Link>
                  <span className="text-zinc-400">
                    {c.grade ? ` · graded ${c.grade}` : ""}
                    {c.followers ? ` · ${c.followers.toLocaleString()} followers` : ""} · <Acct w={c.caller} label="caller wallet" />
                  </span>
                </p>
                {c.crews?.length ? (
                  <p className="mt-1 text-xs text-red-300">
                    {c.crews.map((g) => `${c.handle ? `@${c.handle}` : short(c.caller)}'s crew: ${g.length} wallets on the same calls`).join(" · ")}
                  </p>
                ) : null}
                {c.candidates.map((x) => (
                  <div key={x.wallet} className="mt-2 text-xs text-zinc-400">
                    <p>
                      <Acct w={x.wallet} />{" "}
                      {x.proof.kind ? (
                        <b className="text-red-400">
                          {x.proof.kind === "funded_by_caller" ? "funded by the caller" : "signed a transaction with the caller"}
                          {x.proof.sig ? (
                            <>
                              {" "}
                              (<Tx sig={x.proof.sig}>tx</Tx>)
                            </>
                          ) : null}
                        </b>
                      ) : (
                        <b className="text-amber-400">pattern</b>
                      )}{" "}
                      · front-ran {x.hits} of {x.of} calls · {x.sol_out.toFixed(1)} SOL sold into them
                    </p>
                    <ul className="mt-1 space-y-0.5 pl-3">
                      {x.runs.slice(0, 6).map((r) => (
                        <li key={r.mint}>
                          <CoinLink mint={r.mint} symbol={r.symbol} />{" "}
                          call {day(r.call_at)} {hm(r.call_at)} · <Tx sig={r.buy_sig}>bought</Tx> {Math.round((r.call_at - r.buy_at) / 60)}m before ·{" "}
                          <Tx sig={r.sell_sig}>sold</Tx> {r.sol_out.toFixed(2)} SOL after
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </section>

      <CrewsAcrossCoins />
      <Platforms />

      <p className="mt-6 text-xs text-zinc-600">
        signals from the chain, not accusations: a wallet here did what the links show, and you can read every one. memory
        grows every time someone opens a coin or a launch, so this page fills in with use. rebuilt {p.generated_at.slice(0, 10)}.{" "}
        <Link href="/receipts" className="underline">
          the receipts
        </Link>{" "}
        test the grades.
      </p>
    </main>
  );
}

/**
 * THE PLATFORMS BEHIND THE FRONT-RUNS: the wallets that buy before a call and sell into it are mostly bots, and bots
 * run on trading platforms that leave a fingerprint (a fee wallet taking ~1% of every trade, a gas relayer, a
 * router program). Named only where it's proven; the rest by fingerprint.
 */
/** Distinct on the paper ground, Karma's own tones first. Own-built bots stay grey. */
const PLATFORM_COLOURS = ["#d94a32", "#e07a20", "#7dae2f", "#5b7c99", "#c9a227", "#8e3f24", "#7a5c99", "#2f8f83"];

/** A plain SVG ring: one arc per slice, a gap between them, the headline number in the middle. */
function Donut({ slices, total, center, sub }: { slices: Array<{ n: number; colour: string }>; total: number; center: string; sub: string }) {
  const R = 70, W = 18, C = 2 * Math.PI * R, GAP = 2;
  const lens = slices.map((x) => (x.n / total) * C);
  const starts = lens.map((_, i) => lens.slice(0, i).reduce((a, b) => a + b, 0));
  return (
    <svg viewBox="0 0 180 180" className="mx-auto w-[180px]" role="img" aria-label="share of front-running traders by platform">
      <g transform="rotate(-90 90 90)">
        {slices.map((x, i) => (
          <circle key={i} cx={90} cy={90} r={R} fill="none" stroke={x.colour} strokeWidth={W}
            strokeDasharray={`${Math.max(0, lens[i] - GAP)} ${C}`} strokeDashoffset={-starts[i]} />
        ))}
      </g>
      <text x={90} y={88} textAnchor="middle" fontSize="26" fontWeight="700" fill="currentColor">{center}</text>
      <text x={90} y={106} textAnchor="middle" fontSize="9" fill="currentColor" opacity={0.6}>{sub}</text>
    </svg>
  );
}

/**
 * Crews across coins (scripts/co-crews.ts): wallets that keep turning up together, whatever the coins did.
 * Progressive: 3+ coins is a suspect (counted, never named), 5+ coins at 10× chance is a pattern, a shared
 * first funder on top makes it proven. Only patterns and proven crews are listed.
 */
function CrewsAcrossCoins() {
  const d = coCrews();
  if (!d) return null;
  const shown = d.crews.filter((c) => c.tier !== "suspect");
  const sh = (m: string) => `${m.slice(0, 4)}…`;
  return (
    <section className="mt-6 ink-box px-4 py-4">
      <p className="silk mb-3 text-[10px] tracking-[0.08em]">CREWS ACROSS COINS</p>
      <p className="text-xs text-zinc-500">
        wallets that keep turning up together across coins, as top holders, launch-block buyers, identical-amount buyers or the
        wallets behind a sharp move, whatever the coins did. the evidence builds: together on {d.bar.suspect}+ coins is a{" "}
        <b className="text-zinc-300">suspect</b> (kept, never named); {d.bar.pattern}+ coins, {d.bar.ratio}× more often than chance,
        is a <b className="text-amber-400">pattern</b>; a shared first funder on top is <b className="text-red-400">proven</b>.
        read so far: {d.read.coins.toLocaleString()} coins, {d.read.wallets.toLocaleString()} wallets
        {d.read.bots ? `, ${d.read.bots} bots dropped` : ""}.
      </p>
      <p className="mt-2 text-sm text-zinc-200">
        <b className="text-red-400">{d.tiers.proven}</b> proven · <b className="text-amber-400">{d.tiers.pattern}</b> pattern ·{" "}
        <span className="text-zinc-400">{d.tiers.suspect} suspects building up</span>
      </p>
      {shown.length ? (
        <ul className="mt-3 space-y-3 text-xs">
          {shown.map((c) => (
            <li key={c.id} className="border-t border-foreground/15 pt-2">
              <p className="text-sm text-zinc-100">
                <span className={c.tier === "proven" ? "font-bold text-red-400" : "font-bold text-amber-400"}>crew #{c.id}</span>{" "}
                · {c.wallets.length} wallets together on <b>{c.together} coins</b>
                <span className="text-zinc-500"> · every pair on {c.min_pair}+ coins, {c.min_ratio}× chance</span>
              </p>
              <p className="mt-0.5 text-zinc-400">
                as {[...new Set(c.coins.flatMap((x) => x.roles))].map((r) => ROLE_WORD[r] ?? r).join(", ")}:{" "}
                {c.coins.slice(0, 10).map((x, i) => (
                  <span key={x.mint}>
                    {i ? ", " : ""}
                    <Link href={`/coin/${x.mint}`} className="underline decoration-dotted">{x.symbol ? `$${x.symbol}` : sh(x.mint)}</Link>
                  </span>
                ))}
                {c.coins.length > 10 ? ` +${c.coins.length - 10} more` : ""}
              </p>
              <p className="mt-0.5 text-zinc-500">
                {c.wallets.map((w, i) => (
                  <span key={w}>{i ? " · " : ""}<Acct w={w} label={`${w.slice(0, 4)}…${w.slice(-4)}`} /></span>
                ))}
                {c.funder ? <> · all first funded by <Acct w={c.funder.wallet} /></> : null}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-xs text-zinc-500">nothing past the pattern bar yet. the suspects get re-read every week as more coins come in.</p>
      )}
    </section>
  );
}

async function Platforms() {
  const t = terminalsSeed();
  if (!t || !t.terminals.length) return null;
  // Live: every trade Karma has read anywhere (launch blocks, graded buys, top holders' sells, hunts), rolled up hourly.
  const live = await platformStats(30).catch(() => ({ latest: null, daily: [] }));
  const top = t.terminals.slice(0, 8);
  const history = terminalsHistory();
  // A small trend per platform: its share of front-runners across the study runs, oldest → newest.
  const BARS = "▁▂▃▄▅▆▇█";
  const trend = (id: string) => {
    const xs = history.map((h) => h.shares[id]).filter((x): x is number => typeof x === "number");
    if (xs.length < 2) return null;
    const max = Math.max(...xs, 0.01);
    return xs.slice(-12).map((x) => BARS[Math.min(7, Math.floor((x / max) * 7.99))]).join("");
  };
  // Share of front-running traders per platform, for the donut and the bars. Own-built bots count as one slice.
  const slices = [
    ...top.map((p) => ({ id: p.id, label: p.label, n: p.traders })),
    ...(t.direct ? [{ id: "direct", label: "own-built bots", n: t.direct.traders }] : []),
  ];
  const total = slices.reduce((a, x) => a + x.n, 0) || 1;
  const colour = new Map(slices.map((x, i) => [x.id, x.id === "direct" ? "#8a8478" : PLATFORM_COLOURS[i % PLATFORM_COLOURS.length]]));
  const leaning = t.callers.filter((c) => c.top && c.top.share >= 0.4).sort((a, b) => (b.top?.share ?? 0) - (a.top?.share ?? 0)).slice(0, 8);
  return (
    <section className="mt-6 ink-box px-4 py-4">
      <p className="silk mb-3 text-[10px] tracking-[0.08em]">THE PLATFORMS BEHIND THE FRONT-RUNS</p>
      <p className="text-xs text-zinc-500">
        the wallets that buy before a call and sell into it are mostly bots, and bots run on trading platforms. each
        leaves a fingerprint in its trades: a fee wallet taking ~1% of every buy, a gas relayer, a router program. of{" "}
        {t.sample} sampled front-run buys (from {t.frontruns.toLocaleString()} around graded callers&apos; calls),{" "}
        {Math.round((t.classified / t.sample) * 100)}% trace to one. a platform is named only when a public, open-source
        record names that exact address: DefiLlama&apos;s fee adapters, Jupiter&apos;s platform list, Dune&apos;s Spellbook, or the
        program&apos;s own on-chain metadata. the rest go by fingerprint, since anyone can mint a vanity address.
      </p>
      <div className="mt-4 grid items-center gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
        <Donut slices={slices.map((x) => ({ n: x.n, colour: colour.get(x.id)! }))} total={total} center={`${Math.round((t.classified / t.sample) * 100)}%`} sub="traced to a platform" />
        <ul className="space-y-1.5 text-xs">
          {slices.map((x) => (
            <li key={x.id} className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 shrink-0" style={{ background: colour.get(x.id) }} />
              <span className="w-32 shrink-0 truncate text-zinc-300">{x.label}</span>
              <span className="h-2 flex-1 bg-foreground/10">
                <span className="block h-2" style={{ width: `${(x.n / slices[0].n) * 100}%`, background: colour.get(x.id) }} />
              </span>
              <span className="w-10 shrink-0 text-right tnum text-zinc-400">{Math.round((x.n / total) * 100)}%</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-2 text-[11px] text-zinc-500">share of the front-running traders whose platform we could trace.</p>
      <table className="mt-3 w-full text-xs tnum">
        <thead>
          <tr className="silk text-left text-[9px] tracking-[0.08em] text-zinc-500">
            <th className="py-1 font-normal">PLATFORM</th>
            <th className="pl-3 text-right font-normal">TRADERS</th>
            <th className="pl-3 text-right font-normal">CALLERS</th>
            <th className="pl-3 text-right font-normal">FEE</th>
            {history.length >= 2 ? <th className="pl-3 text-right font-normal">TREND</th> : null}
          </tr>
        </thead>
        <tbody>
          {top.map((p) => (
            <tr key={p.id} className="border-t border-foreground/15">
              <td className="py-1.5">
                <span className="mr-1.5 inline-block h-2 w-2" style={{ background: colour.get(p.id) }} />
                <span className={p.name ? "font-bold text-zinc-100" : "text-zinc-300"}>{p.label}</span>{" "}
                <span className="text-zinc-600">
                  {p.kind} <Acct w={p.fingerprint[0]} />
                </span>
              </td>
              <td className="pl-3 text-right">{p.traders}</td>
              <td className="pl-3 text-right">{p.callers}</td>
              <td className="pl-3 text-right text-zinc-500">{p.fee_pct !== null ? `${p.fee_pct}%` : p.kind === "relayer" ? "gas only" : "–"}</td>
              {history.length >= 2 ? <td className="pl-3 text-right font-mono text-zinc-500">{trend(p.id) ?? ""}</td> : null}
            </tr>
          ))}
          {t.direct ? (
            <tr className="border-t border-foreground/15">
              <td className="py-1.5">
                <span className="text-zinc-300">own-built bots</span>{" "}
                <span className="text-zinc-600">call pump.fun or an AMM directly, no platform fee</span>
              </td>
              <td className="pl-3 text-right">{t.direct.traders}</td>
              <td className="pl-3 text-right text-zinc-600">–</td>
              <td className="pl-3 text-right text-zinc-500">none</td>
              {history.length >= 2 ? <td className="pl-3 text-right font-mono text-zinc-500">{trend("direct") ?? ""}</td> : null}
            </tr>
          ) : null}
          {typeof t.unclassified === "number" ? (
            <tr className="border-t border-foreground/15">
              <td className="py-1.5 text-zinc-500">untraced: no fingerprint we can tie to a platform yet</td>
              <td className="pl-3 text-right text-zinc-500">{Math.round(t.unclassified * 100)}%</td>
              <td className="pl-3 text-right text-zinc-600">–</td>
              <td className="pl-3 text-right text-zinc-600">–</td>
              {history.length >= 2 ? <td className="pl-3 text-right font-mono text-zinc-500">{trend("unclassified") ?? ""}</td> : null}
            </tr>
          ) : null}
        </tbody>
      </table>
      {t.direct?.groups.length ? (
        <p className="mt-3 text-xs text-zinc-500">
          own-built bots, grouped by the shape of their transactions:{" "}
          {t.direct.groups.slice(0, 5).map((g) => `${g.label} (${g.traders})`).join(" · ")}
        </p>
      ) : null}
      {live.latest && live.latest.wallets ? (
        <div className="mt-3 border-t border-foreground/15 pt-2 text-xs text-zinc-400">
          <p>
            <span className="silk mr-2 text-[9px] tracking-[0.1em] text-zinc-500">LIVE</span>
            every trade Karma reads is classified as it&apos;s read: {live.latest.trades.toLocaleString()} trades from{" "}
            {live.latest.wallets.toLocaleString()} wallets so far ({Object.entries(live.latest.by_context)
              .map(([k, n]) => `${n} ${k === "launch" ? "launch-block buys" : k === "buy" ? "graded buys" : k === "sell" ? "top-holder sells" : "front-runs"}`)
              .join(", ")}).
          </p>
          <p className="mt-1">
            wallets by the platform they mostly use:{" "}
            {Object.entries(live.latest.by_wallets)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 6)
              .map(([id, n]) => `${platformLabel(id, live.latest!.names[id] ?? null)} ${Math.round((n / live.latest!.wallets) * 100)}%`)
              .join(" · ")}
          </p>
        </div>
      ) : null}
      <p className="mt-2 text-[11px] text-zinc-600">
        tracked over time: the study re-runs with the daily pipeline on the latest calls{history.length ? `, ${history.length} run${history.length === 1 ? "" : "s"} so far` : ""}. last run{" "}
        {t.generated_at.slice(0, 10)}.
      </p>
      {leaning.length ? (
        <>
          <p className="mt-4 text-xs text-zinc-400">callers whose front-runners lean on one platform:</p>
          <ul className="mt-1 space-y-0.5 text-xs text-zinc-400">
            {leaning.map((c) => (
              <li key={c.caller}>
                <Link href={`/w/${c.caller}`} className="text-zinc-200 hover:underline">
                  {c.handle ? `@${c.handle}` : short(c.caller)}
                </Link>{" "}
                {Math.round((c.top!.share) * 100)}% of {c.traders} front-runners via {c.top!.label}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-zinc-600">
            a signal, not a verdict: a front-runner here is anyone who bought in the 30 minutes before a call and sold
            in the 15 after, and ~20 per caller is a small sample. partly it reflects which platforms a caller&apos;s
            crowd uses.
          </p>
        </>
      ) : null}
    </section>
  );
}

function Big({ v, k }: { v: string; k: string }) {
  return (
    <div className="bg-background px-3 py-3">
      <div className="text-2xl font-bold tnum">{v}</div>
      <div className="mt-1 text-[11px] leading-tight text-zinc-500">{k}</div>
    </div>
  );
}

/** A coin by name, linking to its scan (a coin read: free for $KARMA holders, the daily allowance or a credit for others). */
function CoinLink({ mint, symbol, name }: { mint: string; symbol: string | null; name?: string | null }) {
  const label = symbol ? `$${symbol}` : `${mint.slice(0, 4)}…${mint.slice(-4)}`;
  return (
    <Link href={`/coin/${mint}`} className="text-zinc-200 underline decoration-dotted underline-offset-2 hover:text-zinc-100" title="open the coin scan">
      {label}
      {name && name.toLowerCase() !== (symbol ?? "").toLowerCase() ? <span className="text-zinc-500"> {name}</span> : null}
      <span className="text-zinc-500"> ↗</span>
    </Link>
  );
}

