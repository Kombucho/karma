import type { Metadata } from "next";
import Link from "next/link";
import { readFileSync } from "node:fs";
import path from "node:path";
import Avatar from "../Avatar";
import { GRADE_STYLE, avatarUrlFor, mult } from "@/lib/karma/grade-ui";
import type { Grade } from "@/lib/karma/types";

export const metadata: Metadata = {
  title: "The Receipts — Karma",
  description:
    "We graded every caller on their earlier calls only, then checked what their next calls did. Callers we graded D or F sold into their followers far more often, and following them cost more.",
};

/**
 * The Receipts: the grade, tested on calls it never saw. Read from seed/receipts.json (npm run receipts),
 * so nothing here is hand-entered.
 */
interface Row { bucket: "A+" | "C" | "D" | "F"; callers: number; calls: number; died: number; unfair: number; dumped: number; two_x: number; cost?: number }
interface Receipt {
  wallet: string;
  handle: string | null;
  avatar_url: string | null;
  grade: Grade;
  karma: number;
  graded_on: number;
  mint: string;
  symbol: string | null;
  logo_url: string | null;
  called_at: number;
  label: string | null;
  peak: number | null;
  drop: number | null;
  caller_pnl_sol: number | null;
}
interface Receipts { generated_at: string; callers: number; calls: number; rows: Row[]; bad: Receipt[]; good: Receipt[] }

function load(): Receipts | null {
  try {
    return JSON.parse(readFileSync(path.join(process.cwd(), "seed", "receipts.json"), "utf8"));
  } catch {
    return null;
  }
}

const pc = (x: number, n: number) => `${Math.round((100 * x) / Math.max(n, 1))}%`;
const BUCKET_LABEL: Record<Row["bucket"], string> = { "A+": "B or better", C: "C", D: "D", F: "F" };
const BUCKET_TONE: Record<Row["bucket"], string> = { "A+": "text-lime-400", C: "text-amber-400", D: "text-orange-400", F: "text-red-400" };

export default function ReceiptsPage() {
  const r = load();
  if (!r)
    return (
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10">
        <p className="text-sm text-zinc-500">the receipts are being recomputed. check back shortly.</p>
      </main>
    );

  const top = r.rows.find((x) => x.bucket === "A+")!;
  const low = r.rows.filter((x) => x.bucket === "D" || x.bucket === "F").reduce(
    (a, x) => ({ callers: a.callers + x.callers, calls: a.calls + x.calls, died: a.died + x.died, dumped: a.dumped + x.dumped, cost: a.cost + (x.cost ?? 0) }),
    { callers: 0, calls: 0, died: 0, dumped: 0, cost: 0 },
  );

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10">
      <p className="silk text-[10px] tracking-[0.08em]">▶ THE RECEIPTS — DOES THE GRADE PREDICT ANYTHING?</p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight">Graded on their past. Checked on their next calls.</h1>
      <p className="mt-2 text-sm text-zinc-400">
        anyone can show you the rugs they flagged after the fact. so we did it the hard way: for {r.callers} callers we
        took their calls in order, graded them on the <b className="text-zinc-200">earlier half only</b>, then looked at
        what the <b className="text-zinc-200">later half</b> did. {r.calls.toLocaleString()} calls the grade never saw.
      </p>

      <section className="mt-6 ink-box px-4 py-4">
        <p className="silk mb-3 text-[10px] tracking-[0.08em]">THE NEXT CALL, BY THE GRADE WE&apos;D HAVE GIVEN</p>
        <div className="grid grid-cols-2 gap-px bg-foreground/10">
          <Big v={pc(low.dumped, low.calls)} vs={pc(top.dumped, top.calls)} k="the caller sold into their own followers" />
          <Big v={pc(low.cost, low.calls)} vs={pc(top.cost ?? 0, top.calls)} k="of their next calls cost followers money" />
        </div>
        <p className="mt-2 text-xs text-zinc-500">
          big number: callers we&apos;d have graded D or F ({low.callers}). small number: graded B or better ({top.callers}).
        </p>

        <table className="mt-4 w-full text-sm tnum">
          <thead>
            <tr className="silk text-left text-[9px] tracking-[0.08em] text-zinc-500">
              <th className="py-1 font-normal">GRADED</th>
              <th className="pl-3 text-right font-normal">CALLERS</th>
              <th className="hidden pl-3 text-right font-normal sm:table-cell">NEXT CALLS</th>
              <th className="pl-3 text-right font-normal">SOLD INTO YOU</th>
              <th className="pl-3 text-right font-normal">COST YOU</th>
              <th className="hidden pl-3 text-right font-normal sm:table-cell">DIED</th>
              <th className="pl-3 text-right font-normal">2× SHOT</th>
            </tr>
          </thead>
          <tbody>
            {r.rows.map((x) => (
              <tr key={x.bucket} className="border-t border-foreground/15">
                <td className={`py-1.5 font-bold ${BUCKET_TONE[x.bucket]}`}>{BUCKET_LABEL[x.bucket]}</td>
                <td className="text-right">{x.callers}</td>
                <td className="hidden pl-3 text-right sm:table-cell">{x.calls.toLocaleString()}</td>
                <td className="pl-3 text-right">{pc(x.dumped, x.calls)}</td>
                <td className="pl-3 text-right">{pc(x.cost ?? 0, x.calls)}</td>
                <td className="hidden pl-3 text-right text-zinc-500 sm:table-cell">{pc(x.died, x.calls)}</td>
                <td className="pl-3 text-right text-zinc-500">{pc(x.two_x, x.calls)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-zinc-500">
          read the last columns too: whether the coin died, and the chance of a 2×, barely move with the grade. karma
          doesn&apos;t find you winners, it finds you the people less likely to make you their exit, and whose calls cost
          you less. the F row is {r.rows.find((x) => x.bucket === "F")?.callers}{" "}
          callers, so treat its exact numbers as rough.
        </p>
      </section>

      <section className="mt-6 grid gap-4">
        <Column title="GRADED D OR F → THEIR NEXT CALL" tone="text-red-400" items={r.bad} kind="bad" />
        <Column title="GRADED B OR BETTER → THEIR NEXT CALL" tone="text-lime-400" items={r.good} kind="good" />
      </section>
      <p className="mt-3 text-xs text-zinc-500">
        examples, one per caller, the most recent of each kind. good calls from bad callers and bad calls from good
        callers exist too, which is why the table above is the claim and these are the faces on it.
      </p>

      <p className="mt-6 text-xs text-zinc-600">
        how: each caller needs ≥8 settled calls. the grade on the earlier half is the same model the site ships. one honest
        leak: the market averages the grade is measured against were fit on everyone&apos;s full history. rebuilt{" "}
        {r.generated_at.slice(0, 10)}. <Link href="/audit" className="underline">the audit</Link> has the rest.
      </p>
    </main>
  );
}

function Big({ v, vs, k }: { v: string; vs: string; k: string }) {
  return (
    <div className="bg-background px-3 py-3 text-center">
      <div className="text-3xl font-bold tnum text-red-400">{v}</div>
      <div className="text-sm tnum text-lime-400">vs {vs}</div>
      <div className="mt-1 text-[11px] leading-tight text-zinc-500">{k}</div>
    </div>
  );
}

function Column({ title, tone, items, kind }: { title: string; tone: string; items: Receipt[]; kind: "bad" | "good" }) {
  return (
    <div className="ink-box px-3 py-3">
      <p className={`silk mb-2 text-[10px] tracking-[0.08em] ${tone}`}>{title}</p>
      <ul className="divide-y divide-white/10">
        {items.map((x) => (
          <li key={`${x.wallet}-${x.mint}`} className="flex items-center gap-2.5 py-2">
            <Avatar src={x.avatar_url ?? avatarUrlFor(x.handle)} alt={x.handle ?? x.wallet} size={28} className="shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 text-xs">
              <Link href={`/w/${x.wallet}`} className="block truncate text-zinc-200 hover:underline">
                {x.handle ? `@${x.handle}` : `${x.wallet.slice(0, 4)}…${x.wallet.slice(-4)}`}{" "}
                <span className={GRADE_STYLE[x.grade].text}>{x.grade}</span>
                <span className="text-zinc-600"> on {x.graded_on} calls</span>
              </Link>
              <Link href={`/coin/${x.mint}`} className="block truncate text-zinc-400 hover:underline">
                then called ${x.symbol} · {new Date(x.called_at * 1000).toISOString().slice(5, 10)}
              </Link>
            </div>
            <div className="shrink-0 text-right text-xs tnum">
              {kind === "bad" ? (
                <>
                  <div className="font-bold text-red-400">{x.drop != null ? `${Math.round(x.drop * 100)}%` : "died"}</div>
                  <div className="text-zinc-500">{x.label === "DUMP" ? "caller sold" : "dead on arrival"}</div>
                </>
              ) : (
                <>
                  <div className="font-bold text-lime-400">{mult(x.peak)}</div>
                  <div className="text-zinc-500">peak in 24h</div>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
