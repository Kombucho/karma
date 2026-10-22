import Link from "next/link";
import type { Metadata } from "next";
import { devBoard, type DevRow } from "@/lib/karma/dev-board";
import { GRADE_STYLE, shortWallet } from "@/lib/karma/grade-ui";
import { DEV_PRIORS } from "@/lib/karma/scoring.config";

export const metadata: Metadata = {
  title: "The devs — Karma",
  description: "Every pump.fun dev Karma has graded, on their launches: did anyone buy them, did the dev sell into those buyers, and did they bundle.",
};

/**
 * Static per tab, refreshed every 5 minutes: ?tab= made every visit render (revalidate never applied). Each tab is its
 * own path (/devs/clean); old ?tab= links redirect there (next.config).
 */
export const revalidate = 300;

export type Tab = "dumpers" | "clean" | "factories" | "rest";
const K = (r: DevRow) => r.karma ?? 0;
const TABS: { key: Tab; label: string; sub: string; pick: (r: DevRow) => boolean; sort: (a: DevRow, b: DevRow) => number }[] = [
  { key: "dumpers", label: "Serial dumpers", sub: "devs who sell into the people who bought their launches, far more than the dev norm. worst first.", pick: (r) => r.grade === "D" || r.grade === "F", sort: (a, b) => K(a) - K(b) },
  { key: "clean", label: "Clean devs", sub: "their launches drew buyers, and they rarely sold into them or bundled. best first.", pick: (r) => r.grade === "S" || r.grade === "A", sort: (a, b) => K(b) - K(a) || b.drew - a.drew },
  { key: "factories", label: "Factories & bots", sub: "not graded, not one person's record: launch factories (almost nothing drew buyers) and deploy services or bots (1,000+ launches). most launches first.", pick: (r) => r.standing === "factory" || r.standing === "service", sort: (a, b) => b.launches - a.launches },
  { key: "rest", label: "Around the norm", sub: "graded B or C: about what a typical pump.fun dev does once there are buyers.", pick: (r) => r.grade === "B" || r.grade === "C", sort: (a, b) => K(a) - K(b) },
];

function ago(t: number | null): string {
  if (!t) return "–";
  const s = Date.now() / 1000 - t;
  return s < 3600 ? `${Math.max(1, Math.round(s / 60))}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`;
}

export const TAB_KEYS: Tab[] = TABS.map((x) => x.key);

export default function DevsPage() {
  return <DevsView tab="dumpers" />;
}

export async function DevsView({ tab: t }: { tab: Tab }) {
  const all = await devBoard();
  const tab = TABS.find((x) => x.key === t) ?? TABS[0];
  const rows = all.filter(tab.pick).sort(tab.sort);

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10">
      <h1 className="text-2xl font-bold tracking-tight">The devs</h1>
      <p className="mt-1 text-sm text-zinc-500">
        graded on their launches, not on calls: did anyone buy them (a launch drew buyers once it passed ${DEV_PRIORS.drewBuyersAth / 1000}k), did the dev sell into
        those buyers, and did they bundle the launch. {all.length} devs so far.
      </p>

      <div className="mt-4 flex gap-1 rounded-xl border border-white/10 bg-white/[0.02] p-1">
        {TABS.map((x) => (
          <Link
            key={x.key}
            href={`/devs/${x.key}`}
            className={`flex-1 rounded-lg px-3 py-2 text-center text-sm font-medium transition-colors ${x.key === tab.key ? "bg-white text-black" : "text-zinc-400 hover:text-white"}`}
          >
            {x.label}
            <span className="ml-1.5 text-xs opacity-60">{all.filter(x.pick).length}</span>
          </Link>
        ))}
      </div>
      <p className="mt-3 text-sm text-zinc-500">{tab.sub}</p>

      <div className="mt-4 flex flex-col gap-2">
        {rows.length ? (
          rows.map((r, i) => {
            const gs = r.grade ? GRADE_STYLE[r.grade] : null;
            return (
              <Link key={r.wallet} href={`/w/${r.wallet}`} className="flex items-center gap-3 border-2 border-foreground px-3.5 py-3 transition-colors hover:bg-foreground/5">
                <span className="w-5 shrink-0 text-right text-sm tnum text-zinc-500">{i + 1}</span>
                {gs ? (
                  <span className={`grid h-9 w-9 shrink-0 place-items-center text-lg font-bold ring-1 ${gs.text} ${gs.bg} ${gs.ring}`}>{r.grade}</span>
                ) : (
                  <span className="grid h-9 w-9 shrink-0 place-items-center text-lg font-bold text-zinc-500 ring-1 ring-current" title={r.title}>–</span>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="truncate font-medium">{shortWallet(r.wallet)}</span>
                    <span className="silk shrink-0 border border-current px-1 text-[8px] tracking-[0.1em] text-zinc-500">DEV</span>
                    <span className="hidden truncate text-xs text-zinc-500 sm:inline">{r.title}</span>
                  </div>
                  <p className="truncate text-xs text-zinc-500">{r.verdict}</p>
                </div>
                <div className="hidden shrink-0 gap-4 text-right text-xs tnum sm:flex">
                  <Stat v={`${r.drew}/${r.settled}`} k="drew buyers" />
                  <Stat v={`${r.dumps}/${r.bought}`} k="sold into" />
                  <Stat v={ago(r.last_launch)} k="last launch" />
                </div>
                <span className="w-10 shrink-0 text-right text-lg font-bold tnum">{r.karma ?? "–"}</span>
              </Link>
            );
          })
        ) : (
          <p className="rounded-xl border border-white/10 px-4 py-10 text-center text-sm text-zinc-500">nothing here yet.</p>
        )}
      </div>
      <p className="mt-6 text-xs text-zinc-500">
        a dev appears here once anyone looks them up. a letter needs {DEV_PRIORS.minJudged} launches that drew buyers with the dev holding a bag;
        {" "}{all.filter((r) => r.standing === "too_few").length} devs don&apos;t have that yet and {all.filter((r) => r.standing === "launchpad").length} are launchpads, so they aren&apos;t listed. the grade is
        against the dev norm, not the caller one: once a launch draws buyers, most devs sell out at a profit and let it die about 4 times in 5. <Link href="/methodology" className="underline">how it&apos;s built</Link>
      </p>
    </main>
  );
}

function Stat({ v, k }: { v: string; k: string }) {
  return (
    <div className="w-16">
      <div className="font-medium text-zinc-300">{v}</div>
      <div className="text-[10px] uppercase tracking-wide text-zinc-600">{k}</div>
    </div>
  );
}
