import { devBoard } from "@/lib/karma/dev-board";
import Link from "next/link";
import SearchBox from "./SearchBox";
import BoardRow from "./BoardRow";
import BuyKarma from "./BuyKarma";
import FortuneCookie from "./FortuneCookie";
import HeroGallery, { type GalleryPerson } from "./HeroGallery";
import TryOne from "./TryOne";
import { coverageStats, getLiveLeaderboard, getWalletReport, gradeIndex, getQuotes } from "@/lib/karma/data";
import { avatarUrlFor } from "@/lib/karma/grade-ui";
import { evmChains } from "@/lib/karma/sources/evm";
import { readCorpus } from "@/lib/karma/corpus";

/** Small live counts for WHAT KARMA READS, from the committed seeds (null when a file isn't there). */
function seedCount<T>(file: string, pick: (j: T) => number): number | null {
  try {
    return pick(JSON.parse(readCorpus("seed", file)) as T);
  } catch {
    return null;
  }
}

/**
 * Home, to the letter of Front-end/Karma v3.dc.html: two-panel hero (pitch + the guy who got
 * rugged), THE ORACLE check-in desk, chads/larpers teasers, THE SCALE with the fortune
 * cookie, HOW IT GRADES as the numbered grid, then the $KARMA counter. Pixel headings,
 * typewriter UI, serif prose — three textures, one paper.
 */

/** The fixed demo chips — specific states to show, not a population to sample from. Chad and
 *  Larper are drawn at random from the corpus in <TryOne>. */
const TRY_FIXED = [
  { label: "NO RECEIPTS", wallet: "CxgPWvH2GoEDENELne2XKAR2z2Fr4shG2uaeyqZceGve" },
  { label: "A COLD WALLET", wallet: "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM" },
];

const FIVE = [
  { n: "01", t: "THE CALL", d: "you bought when they called. did the coin give room to sell at a real profit before it turned? that window is the call, measured not vibed." },
  { n: "02", t: "SOLD INTO YOU", d: "they were in before they posted, and half their bag was gone within 30 minutes of the call, at a profit. your buy was their exit. timed from their own trades." },
  { n: "03", t: "YOUR MONEY", d: "down a day later, dead with no way out, or the call went quiet and nobody bought. a caller who rode it down with you is a bad picker, not a dumper." },
  { n: "04", t: "VS THE TRENCHES", d: "3 in 4 calls cost followers money and 1 in 5 get sold into, so every record is read against that, never against zero." },
  { n: "05", t: "EVIDENCE WEIGHT", d: "thin records pull toward the trench average by how much could be luck. nobody buys an A on one good week." },
];

/**
 * Static, refreshed every 5 minutes in the background: a cold render waits ~2.5s on the stored caller reports
 * (plus the function's own cold boot), and the page used to render per visit, so a first visit after a quiet
 * spell sat on a blank tab. The board, faces and counts are fine five minutes old.
 */
export const revalidate = 300;

export default async function Home() {
  const board = await getLiveLeaderboard();
  const grades = gradeIndex();
  const stats = coverageStats();
  // Live counts: every graded caller (committed history + everyone graded on a lookup) and every graded dev.
  const liveCallers = [...board.highest, ...board.shame].filter((r) => r.grade).length || stats.graded;
  const liveDevs = (await devBoard().catch(() => [])).length;

  const chads = board.highest.slice(0, 3);
  const ruggers = board.shame.slice(0, 3);

  // The hero wall: real graded callers, chads and larpers alike, that carry a handle to show a face.
  // The faces swap daily — a date-seeded window over the rostered callers that advances at UTC
  // midnight, so the wall feels alive without the cron having to write anything. Balanced 6 chads,
  // 6 larpers; the whole roster cycles through over successive days.
  const daySeed = Math.floor(Date.now() / 86_400_000);
  const rotate = <T,>(arr: T[], n: number): T[] => {
    if (arr.length <= n) return arr;
    const start = (daySeed * 7) % arr.length; // step by a prime so consecutive days don't overlap much
    return Array.from({ length: n }, (_, i) => arr[(start + i) % arr.length]);
  };
  // A face we can always load: the pump.fun picture on their report. Callers without one (X picture only, behind
  // unavatar's daily quota) fill in only when there aren't enough with one.
  const pumpFace = (r: (typeof board.highest)[number]) => r.avatar ?? getWalletReport(r.wallet)?.identity?.avatar_url ?? null;
  const withFace = (rows: typeof board.highest) => {
    const named = rows.filter((r) => r.handle);
    const faced = named.filter((r) => pumpFace(r));
    return faced.length >= 6 ? faced : named;
  };
  const seen = new Set<string>();
  const gallery: GalleryPerson[] = [...rotate(withFace(board.highest), 6), ...rotate(withFace(board.shame), 6)]
    .filter((r) => !seen.has(r.wallet) && seen.add(r.wallet))
    // pump.fun's own picture first (no quota), then the X picture via unavatar (keyless, ~50 lookups a day, then 429).
    .map((r) => ({
      handle: r.handle!,
      wallet: r.wallet,
      grade: r.grade,
      title: r.title,
      srcs: [pumpFace(r), avatarUrlFor(r.handle)].filter((x): x is string => !!x),
    }));

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-3 pb-16 pt-4 sm:px-5">
      {/* ── hero: pitch + the guy who got rugged ── */}
      <div className="grid gap-3 sm:grid-cols-[3fr_2fr]">
        <div className="ink-box flex flex-col px-5 py-5">
          <p className="silk text-[clamp(13px,1.7vw,20px)] font-bold uppercase leading-relaxed tracking-[0.04em]">
            Karma is born to help you stop being exit liquidity. a{" "}
            <span className="text-green-400">trust layer</span> on who&apos;s calling, based on
            their on-chain activity.
          </p>
        </div>

        <HeroGallery people={gallery} />
      </div>

      {/* ── the oracle ── */}
      <section id="check" className="mt-3 border-2 border-foreground">
        <div className="silk flex items-center justify-between bg-foreground px-3 py-2 text-[10px] tracking-[0.1em] text-background">
          <span>▶ THE ORACLE</span>
          <span className="opacity-60">AWAITING INPUT</span>
        </div>
        <div className="bg-background px-4 py-5 sm:px-6">
          <SearchBox />
          <TryOne
            chads={board.highest.map((r) => r.wallet)}
            larpers={board.shame.map((r) => r.wallet)}
            fixed={TRY_FIXED}
          />
          <p className="mt-3 text-xs text-zinc-500">
            {liveCallers} callers graded · {stats.calls.toLocaleString()} calls · {stats.coins.toLocaleString()}{" "}
            coins · paste a CA instead and the oracle reads the holders · not financial advice
          </p>
        </div>
      </section>

      {/* ── what karma reads: every layer, one tile each, with a live number and a way in ── */}
      <WhatItReads graded={liveCallers} devCount={liveDevs} />

      {/* ── boards teaser ── */}
      <div id="ledger" className="mt-3 grid min-w-0 gap-3 scroll-mt-4">
        <Teaser title="chads" subtitle="the chain matches the thread" href="/leaderboard/highest">
          {chads.map((row, i) => (
            <BoardRow key={row.wallet} row={row} rank={i + 1} grade={grades.get(row.wallet)?.grade ?? null} title={grades.get(row.wallet)?.title ?? null} />
          ))}
        </Teaser>
        <Teaser title="larpers" subtitle="the thread says alpha, the chain says exit" href="/leaderboard/shame">
          {ruggers.map((row, i) => (
            <BoardRow key={row.wallet} row={row} rank={i + 1} grade={grades.get(row.wallet)?.grade ?? null} title={grades.get(row.wallet)?.title ?? null} />
          ))}
        </Teaser>
      </div>

      {/* ── the scale + fortune cookie ── */}
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="ink-box px-5 py-4">
          <p className="silk mb-3 text-[10px] tracking-[0.1em] text-zinc-500">THE SCALE</p>
          <ul className="space-y-2.5">
            {(
              [
                ["S", "Chad", "text-green-400", "rarely sells into you, and followers did clearly better than usual"],
                ["A", "Solid", "text-green-400", "followers did better than usual"],
                ["B", "Fair", "text-lime-400", "about as good as a typical caller for followers"],
                ["C", "Coinflip", "text-amber-400", "below typical for followers, or nothing ever hit"],
                ["D", "Exit Liquidity", "text-orange-400", "they sell into the room they filled"],
                ["F", "Larper", "text-red-400", "your bags funded their exit, repeatedly"],
                ["—", "No record", "text-zinc-500", "under 3 settled calls. nothing to read, no grade"],
              ] as const
            ).map(([g, t, c, d]) => (
              <li key={t} className="flex items-baseline gap-3">
                <span className={`silk w-5 shrink-0 text-sm font-bold ${c}`}>{g}</span>
                <span className="serif w-32 shrink-0 text-lg font-bold">{t}</span>
                <span className="serif text-[15px] text-zinc-400">{d}</span>
              </li>
            ))}
          </ul>
        </div>
        <FortuneCookie community={getQuotes()} />
      </div>

      {/* ── how it grades ── */}
      <section id="judge" className="mt-3 border-2 border-foreground">
        <div className="silk bg-foreground px-3 py-2 text-[10px] tracking-[0.1em] text-background">
          ▶ HOW IT GRADES — FIVE NUMBERS, NOTHING ELSE
        </div>
        <div className="grid bg-background sm:grid-cols-2 lg:grid-cols-5">
          {FIVE.map((f, i) => (
            <div key={f.n} className={`px-4 py-4 ${i > 0 ? "border-t-2 border-foreground sm:border-t-0 sm:border-l-2" : ""}`}>
              <p className="silk text-[10px] tracking-[0.1em] text-zinc-500">{f.n}</p>
              <p className="silk mt-1.5 text-[11px] font-bold tracking-[0.06em]">{f.t}</p>
              <p className="serif mt-2 text-[15px] leading-snug text-zinc-400">{f.d}</p>
            </div>
          ))}
        </div>
        <div className="silk border-t-2 border-foreground px-3 py-2 text-[9px] tracking-[0.1em] text-zinc-500">
          FULL WORKING ON <Link href="/methodology" className="text-foreground">THE METHODOLOGY</Link> · TESTED ON <Link href="/receipts" className="text-foreground">THE RECEIPTS</Link> · WALLETS THAT COME BACK ON <Link href="/proof" className="text-foreground">THE PROOF</Link> · WE GRADE OURSELVES TOO, ON <Link href="/audit" className="text-foreground">THE AUDIT</Link>
        </div>
      </section>

      <BuyKarma />
    </main>
  );
}

function WhatItReads({ graded, devCount }: { graded: number; devCount: number }) {
  const crews = seedCount<{ crews: unknown[] }>("proof.json", (j) => j.crews.length);
  const crewWallets = seedCount<{ crews: Array<{ wallets: string[] }> }>("proof.json", (j) => j.crews.reduce((a, c) => a + c.wallets.length, 0));
  const tested = seedCount<{ calls: number }>("receipts.json", (j) => j.calls);
  const devs = seedCount<{ dump_prior?: { launches: number } }>("dev_sample.json", (j) => j.dump_prior?.launches ?? 0);
  const indexedEvm = evmChains().filter((c) => c.blockscout).length;
  const fomo = seedCount<{ traders: Array<{ evidence: string | null }> }>("fomo_traders.json", (j) => j.traders.filter((t) => t.evidence).length);
  const tiles: Array<{ k: string; v: string; d: string; href: string; cta: string }> = [
    { k: "CALLERS", v: `${graded}`, d: "graded on whether they sell into the people they call in, and whether their coins die on them.", href: "/leaderboard", cta: "the board" },
    { k: "DEVS", v: devCount ? `${devCount}` : "dev karma", d: `graded on their launches: did they sell into the people who bought, and did they bundle. measured against ${devs ? `${Math.round(devs / 1000)}k` : "thousands of"} launches.`, href: "/devs", cta: "the devs" },
    { k: "TRADERS & FOMO", v: fomo ? `${fomo} on fomo` : "fomo", d: "no public calls? their buys are graded as calls. buys placed on Fomo, where followers copy them, are tagged as Fomo calls.", href: "/w/AnCMde5PQzP7hVQmh5TeeCiUgGAqTY8kK9d9o91nEs3Q", cta: "a fomo wallet" },
    { k: "COINS, TODAY", v: `${evmChains().length + 1} chains`, d: `who holds it now and their record, who sold in the last 24h, the launch block on pump.fun, Meteora or any pool. that's Solana in full; ${indexedEvm} EVM chains get the full holder book from an indexer, the other ${evmChains().length - indexedEvm} as far back as their free public nodes reach.`, href: "/coin/2RSsw9tntE1RmoiPnNFiu93EzQu2eLnCAzvZiqMSoatH", cta: "read a coin" },
    { k: "MEMORY", v: crews !== null ? `${crews} crews` : "crews", d: `wallets that come back: ${crewWallets ?? "the"} wallets bundling launch after launch together, every one linked to the chain.`, href: "/proof", cta: "the proof" },
    { k: "RECEIPTS", v: tested ? tested.toLocaleString() : "tested", d: "calls the grade never saw: grades set on the earlier half of each record, checked against the later half.", href: "/receipts", cta: "the receipts" },
  ];
  return (
    <section className="mt-3 border-2 border-foreground">
      <div className="silk bg-foreground px-3 py-2 text-[10px] tracking-[0.1em] text-background">▶ WHAT KARMA READS</div>
      <div className="grid bg-background sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((t, i) => (
          <Link
            key={t.k}
            href={t.href}
            className={`block px-4 py-4 no-underline hover:bg-white/[0.03] ${i > 0 ? "border-t-2 border-foreground" : ""} ${i % 3 ? "lg:border-l-2" : ""} ${i < 3 ? "lg:border-t-0" : ""} ${i % 2 ? "sm:border-l-2" : ""} ${i < 2 ? "sm:border-t-0" : ""} border-foreground`}
          >
            <p className="silk text-[10px] tracking-[0.1em] text-zinc-500">{t.k}</p>
            <p className="mt-1 text-2xl font-bold tnum">{t.v}</p>
            <p className="serif mt-1.5 text-[14px] leading-snug text-zinc-400">{t.d}</p>
            <p className="silk mt-2 text-[9px] tracking-[0.1em] text-green-400">{t.cta} →</p>
          </Link>
        ))}
      </div>
    </section>
  );
}

function Teaser({
  title,
  subtitle,
  href,
  children,
}: {
  title: string;
  subtitle: string;
  href: string;
  children: React.ReactNode;
}) {
  const rows = Array.isArray(children) ? children : [children];
  const hasRows = rows.filter(Boolean).length > 0;
  return (
    <section className="ink-box min-w-0 px-4 py-4">
      <div className="mb-3 flex items-end justify-between">
        <div>
          <h2 className={`text-base ${title === "larpers" ? "text-red-400" : "text-green-400"}`}>{title}</h2>
          <p className="silk text-[9px] tracking-[0.08em] text-zinc-500">{subtitle}</p>
        </div>
        <Link href={href} className="silk text-[10px] tracking-[0.08em]">
          SEE ALL →
        </Link>
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        {hasRows ? children : <p className="px-4 py-6 text-center text-sm text-zinc-500">nothing here.</p>}
      </div>
    </section>
  );
}
