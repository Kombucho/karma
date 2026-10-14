import type { Metadata } from "next";
import Link from "next/link";
import { readFileSync } from "node:fs";
import { db } from "@/lib/karma/db";

// Re-read the live snapshot every five minutes while the grading run fills it.
export const revalidate = 300;
import path from "node:path";
import { GRADE_STYLE } from "@/lib/karma/grade-ui";
import TrenchesBubbles from "./TrenchesBubbles";
import type { TrenchesSnapshot } from "./types";

export const metadata: Metadata = {
  title: "The Trenches — Karma",
  description:
    "The people at the top of pump.fun's PnL boards, graded on whether they dump on the people who follow them. Making money and being safe to follow are different things.",
};

/**
 * The trenchers snapshot: pump.fun's top PnL boards as a field of bubbles, each one a trader,
 * coloured by their Karma grade. Read live from the store (`trenches:latest`, written by npm run trenches as it
 * grades), else seed/trenches.json, else the dev fixture seed/trenches.sample.json (and the page says so).
 */
async function load(): Promise<{ snap: TrenchesSnapshot; sample: boolean } | null> {
  const c = db();
  if (c) {
    const { data } = await c.from("wallet_facts").select("v").eq("key", "trenches:latest").maybeSingle().then((r) => r, () => ({ data: null }));
    const snap = data?.v as TrenchesSnapshot | undefined;
    if (snap && Array.isArray(snap.people) && snap.people.length) return { snap, sample: false };
  }
  for (const [file, sample] of [["trenches.json", false], ["trenches.sample.json", true]] as const) {
    try {
      const snap = JSON.parse(readFileSync(path.join(process.cwd(), "seed", file), "utf8")) as TrenchesSnapshot;
      if (Array.isArray(snap.people)) return { snap, sample };
    } catch {
      /* try the next file */
    }
  }
  return null;
}

const usd = (x: number) =>
  x >= 1e6 ? `$${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `$${Math.round(x / 1e3)}k` : `$${Math.round(x)}`;
const share = (x: number, of: number) => `${Math.round((100 * x) / Math.max(of, 1e-9))}%`;

export default async function TrenchesPage() {
  const loaded = await load();
  if (!loaded || loaded.snap.people.length === 0)
    return (
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10">
        <p className="text-sm text-zinc-500">the trenches snapshot is being taken. check back shortly.</p>
      </main>
    );
  const { snap, sample } = loaded;
  const people = snap.people.filter((p) => p.wallet && Number.isFinite(p.pnl_usd));

  // Summary, all from the file: how many, how many graded, and who holds the board's PnL.
  const graded = people.filter((p) => p.grade);
  const pos = (x: number) => Math.max(0, x);
  const totalPnl = people.reduce((a, p) => a + pos(p.pnl_usd), 0);
  const badPnl = people.filter((p) => p.grade === "D" || p.grade === "F").reduce((a, p) => a + pos(p.pnl_usd), 0);
  const goodPnl = people
    .filter((p) => p.grade === "S" || p.grade === "A" || p.grade === "B")
    .reduce((a, p) => a + pos(p.pnl_usd), 0);
  const top10 = [...people].sort((a, b) => b.pnl_usd - a.pnl_usd).slice(0, 10);
  const top10Bad = top10.filter((p) => p.grade === "D" || p.grade === "F").length;
  const styled = people.filter((p) => p.style && p.style !== "mixed" && p.style !== "no-data");
  const dumpers = styled.filter((p) => p.style === "dumper" || p.style === "sniper").length;
  const leader = top10[0];

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-3 pb-10 pt-8 sm:px-5">
      <div className="max-w-2xl">
        <p className="silk text-[10px] tracking-[0.08em]">▶ THE TRENCHES — PUMP.FUN&apos;S TOP PNL, GRADED</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">The trenchers snapshot</h1>
        <p className="serif mt-2 text-[17px] leading-snug text-zinc-300">
          The people at the top of pump.fun&apos;s PnL boards, graded on whether they dump on the people who follow
          them. Making money and being safe to follow are different things.
        </p>
      </div>

      {/* summary strip */}
      <section className="mt-5 grid grid-cols-2 gap-px border-2 border-foreground bg-foreground sm:grid-cols-4">
        <Stat v={String(people.length)} k="traders on the boards" />
        <Stat v={share(graded.length, people.length)} k={`graded by karma (${graded.length})`} />
        <Stat
          v={share(badPnl, totalPnl)}
          tone="text-red-400"
          sub={<span className="text-lime-400">vs {share(goodPnl, totalPnl)} B or better</span>}
          k="of the boards' PnL is held by D and F"
        />
        <Stat
          v={`${top10Bad}/10`}
          tone={top10Bad >= 4 ? "text-red-400" : "text-foreground"}
          k="of the top ten by PnL are graded D or F"
        />
      </section>
      <p className="mt-2 text-xs text-zinc-500">
        {leader ? (
          <>
            #1 by PnL: {leader.handle ? `@${leader.handle}` : `${leader.wallet.slice(0, 4)}…${leader.wallet.slice(-4)}`},{" "}
            {usd(leader.pnl_usd)},{" "}
            {leader.grade ? (
              <span className={GRADE_STYLE[leader.grade].text}>
                graded {leader.grade} ({GRADE_STYLE[leader.grade].title.toLowerCase()})
              </span>
            ) : (
              "not graded yet"
            )}
            .{" "}
          </>
        ) : null}
        {styled.length ? `${share(dumpers, styled.length)} of those with a read trading style snipe or dump whole bags.` : null}
      </p>

      <TrenchesBubbles people={people} />

      <p className="mt-4 max-w-2xl text-xs text-zinc-600">
        how: everyone on pump.fun&apos;s daily, weekly and monthly PnL boards, best rank kept. callers are graded on their
        calls, everyone else on their own buys: did the people buying after them get dumped on. PnL is pump.fun&apos;s
        number, not ours. {sample ? <b className="text-red-400">sample data, the live snapshot isn&apos;t in yet. </b> : null}
        snapshot {snap.generated_at.slice(0, 10)}. <Link href="/methodology" className="underline">how it grades</Link>.
      </p>
    </main>
  );
}

function Stat({ v, k, sub, tone = "text-foreground" }: { v: string; k: string; sub?: React.ReactNode; tone?: string }) {
  return (
    <div className="bg-background px-3 py-3">
      <div className={`text-3xl font-bold tnum ${tone}`}>{v}</div>
      {sub ? <div className="text-xs tnum">{sub}</div> : null}
      <div className="mt-1 text-[11px] leading-tight text-zinc-500">{k}</div>
    </div>
  );
}
