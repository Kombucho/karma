import Link from "next/link";
import { getLatestWalletReport, identityFor } from "@/lib/karma/data";
import { getRelations, type Relation } from "@/lib/karma/relations";

/**
 * How this wallet is tied to others: who trades before its calls or copies it, who it arrives with, who paid its
 * first SOL, which crew it bundles with. Rebuilt daily by scripts/relations.ts; each tie says whether it is a
 * pattern (past chance, against shuffled callers) or proven (a transaction), and links what it stands on.
 */
const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;
const MAX_ROWS = 8;

async function nameOf(wallet: string): Promise<string | null> {
  const id = identityFor(wallet);
  if (id?.handle) return id.handle;
  const r = await getLatestWalletReport(wallet).catch(() => null);
  return r?.identity?.x_username ?? r?.handle ?? null;
}

function Who({ wallet, names }: { wallet: string; names: Map<string, string | null> }) {
  const n = names.get(wallet);
  return (
    <Link href={`/w/${wallet}`} className="text-zinc-200 hover:underline">
      {n ? `@${n}` : short(wallet)}
    </Link>
  );
}

const callsOf = (r: Relation) => (r.stats?.k != null && r.stats?.n != null ? ` on ${r.stats.k} of ${r.stats.n} calls` : "");
const ROLE: Record<string, string> = {
  front_runner: "buys first, sells after the call",
  early_holder: "buys first and holds",
  seller: "sells before the call",
  two_way: "trades both ways",
};

function line(r: Relation, names: Map<string, string | null>) {
  const who = <Who wallet={r.other} names={names} />;
  const role = r.role && ROLE[r.role] ? ` (${ROLE[r.role]})` : "";
  switch (r.kind) {
    case "precedes":
      return r.dir === "out" ? <>trades in the 30 minutes before {who}&apos;s calls{callsOf(r)}{role}</> : <>{who} trades in the 30 minutes before this wallet&apos;s calls{callsOf(r)}{role}</>;
    case "follows":
      return r.dir === "out" ? <>buys within seconds of {who}{callsOf(r)}</> : <>{who} buys within seconds of this wallet{callsOf(r)}: a copy bot or a shadow</>;
    case "peer":
      return (
        <>
          arrives with {who} before {r.stats?.caller ? <Who wallet={String(r.stats.caller)} names={names} /> : "the same caller"}&apos;s calls
          {r.stats?.funder ? <>, and both got their first SOL from {short(String(r.stats.funder))}</> : null}
        </>
      );
    case "funded":
      return r.dir === "out" ? <>paid {who}&apos;s first SOL</> : <>got its first SOL from {who}</>;
    case "side_wallet":
      return r.dir === "out" ? <>side wallet of {who}</> : <>{who} is its side wallet</>;
    case "crew":
      return <>bought {r.stats?.launches ?? "2+"} of the same creation blocks as {who}</>;
  }
}

function evidence(r: Relation) {
  const sig = r.premises.find((p) => p.length > 80 && !p.includes(":"));
  if (sig) return <a href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted">tx</a>;
  const mint = r.kind === "crew" ? r.premises[0] : r.premises.find((p) => p.startsWith("call:"))?.split(":")[2];
  return mint ? <Link href={`/coin/${mint}`} className="underline decoration-dotted">{r.kind === "crew" ? "launch" : "a call"}</Link> : null;
}

export default async function Relations({ wallet }: { wallet: string }) {
  const all = (await getRelations([wallet])).get(wallet) ?? [];
  if (!all.length) return null;
  // Proven first; then who moves before a call, then who arrives with it, copies it, funds it, bundles with it;
  // inside a kind the tightest pattern (lowest p, most shared launches) first.
  const ORDER: Relation["kind"][] = ["side_wallet", "funded", "precedes", "peer", "follows", "crew"];
  const p = (r: Relation) => (typeof r.stats?.p === "number" ? r.stats.p : 1 / (1 + Number(r.stats?.launches ?? r.stats?.together ?? 0)));
  const rows = [...all]
    .sort((a, b) => Number(b.tier === "proven") - Number(a.tier === "proven") || ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || p(a) - p(b))
    .slice(0, MAX_ROWS);
  // On a caller's page: the wallets trading before its calls that the chain ties together (one personal funder).
  const early = all.filter((r) => r.kind === "precedes" && r.dir === "in").map((r) => r.other);
  const tied = early.length
    ? [...(await getRelations(early))].flatMap(([w, rs]) => rs.filter((r) => r.kind === "peer" && r.tier === "proven" && r.stats?.caller === wallet && w < r.other).map((r) => ({ a: w, b: r.other, funder: String(r.stats?.funder ?? ""), sig: r.premises[0] })))
    : [];
  const others = [...new Set([...rows.flatMap((r) => [r.other, ...(r.stats?.caller ? [String(r.stats.caller)] : [])]), ...tied.flatMap((t) => [t.a, t.b])])];
  const names = new Map(await Promise.all(others.map(async (w) => [w, await nameOf(w)] as const)));

  const count = (k: Relation["kind"], dir?: Relation["dir"]) => all.filter((r) => r.kind === k && (dir === undefined || r.dir === dir)).length;
  const proven = all.filter((r) => r.tier === "proven").length + tied.length;
  const summary = [
    count("precedes", "in") && `${count("precedes", "in")} wallet${count("precedes", "in") === 1 ? "" : "s"} trade before its calls`,
    count("follows", "in") && `${count("follows", "in")} copy it within seconds`,
    count("precedes", "out") && `trades before the calls of ${count("precedes", "out")} caller${count("precedes", "out") === 1 ? "" : "s"}`,
    count("follows", "out") && `copies ${count("follows", "out")} caller${count("follows", "out") === 1 ? "" : "s"}`,
    count("peer") && `arrives with ${count("peer")} other wallet${count("peer") === 1 ? "" : "s"}`,
    count("crew") && `bundles launches with ${count("crew")} crew mate${count("crew") === 1 ? "" : "s"}`,
    count("funded", "out") && `paid the first SOL of ${count("funded", "out")} wallet${count("funded", "out") === 1 ? "" : "s"}`,
  ].filter(Boolean);

  return (
    <div className="mb-3 border-2 border-sky-500/40 bg-sky-500/5 px-4 py-3">
      <p className="silk text-[10px] tracking-[0.1em] text-sky-400">⇄ TIED TO · WALLET RELATIONSHIPS, SEPARATE FROM THE GRADE</p>
      {summary.length ? (
        <p className="mt-1 text-sm text-zinc-200">
          {summary.join("; ")}
          {proven ? `. ${proven} tie${proven === 1 ? "" : "s"} proven on-chain` : ""}.
        </p>
      ) : null}
      <ul className="mt-2 space-y-0.5 text-xs text-zinc-400">
        {tied.map((t) => (
          <li key={`tied${t.a}${t.b}`} className="flex flex-wrap items-baseline gap-x-2">
            <span className="silk text-[9px] tracking-[0.08em] text-emerald-400">PROVEN</span>
            <span>
              <Who wallet={t.a} names={names} /> and <Who wallet={t.b} names={names} /> trade before its calls together, and both got their first SOL from {short(t.funder)}
            </span>
            {t.sig ? <a href={`https://solscan.io/tx/${t.sig}`} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted">tx</a> : null}
          </li>
        ))}
        {rows.map((r) => (
          <li key={`${r.kind}${r.dir}${r.other}`} className="flex flex-wrap items-baseline gap-x-2">
            <span className={`silk text-[9px] tracking-[0.08em] ${r.tier === "proven" ? "text-emerald-400" : "text-zinc-500"}`}>{r.tier === "proven" ? "PROVEN" : "PATTERN"}</span>
            <span>{line(r, names)}</span>
            {evidence(r)}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-[11px] text-zinc-500">
        {all.some((r) => r.kind !== "crew" && r.tier === "pattern")
          ? "A trading pattern clears chance after a Bonferroni correction, checked against the same calls with callers shuffled. "
          : ""}
        {all.some((r) => r.kind === "crew") ? "Crew mates bought 2 or more of the same creation blocks. " : ""}
        Proven means a transaction shows the tie. Exchange and service funders never count.
      </p>
    </div>
  );
}
