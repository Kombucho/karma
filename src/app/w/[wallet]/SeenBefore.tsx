import Link from "next/link";
import { getSightings, type Sighting } from "@/lib/karma/wallet-memory";

/**
 * What wallet memory holds on this wallet: launches it bundled, calls it front-ran, callers it's a proven side
 * wallet of. A record carried across coins, separate from the grade. Every row links to the chain.
 */
const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;

export default async function SeenBefore({ wallet }: { wallet: string }) {
  const list = (await getSightings([wallet])).get(wallet) ?? [];
  if (!list.length) return null;
  const bundles = list.filter((s) => s.kind === "bundle" || s.kind === "fast_exit");
  const fast = bundles.filter((s) => s.kind === "fast_exit").length;
  const fronts = list.filter((s) => s.kind === "front_run");
  const sides = list.filter((s) => s.kind === "side_wallet");
  const callers = [...new Set(fronts.map((s) => s.with).filter(Boolean))] as string[];
  // A single creation-block buy isn't a record; show memory once there's a pattern or a proven link.
  if (bundles.length < 2 && !fronts.length && !sides.length) return null;

  const row = (s: Sighting) => (
    <li key={`${s.kind}${s.mint}${s.with}`} className="flex flex-wrap items-baseline gap-x-2">
      <Link href={`/coin/${s.mint}`} className="text-zinc-200 hover:underline">
        {s.symbol ? `$${s.symbol}` : short(s.mint)}
      </Link>
      <span className="text-zinc-600">{new Date(s.at * 1000).toISOString().slice(0, 10)}</span>
      {s.kind === "front_run" ? (
        <span>sold {s.sol?.toFixed(2)} SOL into a call by {s.with ? <Link href={`/w/${s.with}`} className="underline">{short(s.with)}</Link> : "a caller"}</span>
      ) : (
        <span>{s.pct != null ? `${s.pct.toFixed(1)}% of supply in the creation block` : "creation-block buyer"}{s.exited_s != null ? `, out in ${s.exited_s}s` : ""}</span>
      )}
      {s.sig ? (
        <a href={`https://solscan.io/tx/${s.sig}`} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted">tx</a>
      ) : s.slot ? (
        <a href={`https://solscan.io/block/${s.slot}`} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted">block</a>
      ) : null}
    </li>
  );

  return (
    <div className="mb-3 border-2 border-amber-500/50 bg-amber-500/10 px-4 py-3">
      <p className="silk text-[10px] tracking-[0.1em] text-amber-500">↻ SEEN BEFORE · WALLET MEMORY, SEPARATE FROM THE GRADE</p>
      <p className="mt-1 text-sm text-zinc-200">
        {[
          bundles.length >= 2 ? `Bought the creation block of ${bundles.length} launches${fast ? ` (out within seconds on ${fast})` : ""}` : null,
          fronts.length ? `bought before and sold into ${fronts.length} call${fronts.length === 1 ? "" : "s"} by ${callers.length} caller${callers.length === 1 ? "" : "s"}` : null,
          sides.length
            ? `side wallet of ${sides.map((s) => `${short(s.with ?? "")} (${s.sig ? "proven" : "pattern: 10+ calls over 2+ weeks"})`).join(", ")}`
            : null,
        ]
          .filter(Boolean)
          .join("; ")}
        .
      </p>
      <ul className="mt-2 space-y-0.5 text-xs text-zinc-400">{[...sides, ...fronts, ...bundles].slice(0, 6).map(row)}</ul>
      <p className="mt-2 text-[11px] text-zinc-500">
        Read from the chain, every row links to it. <Link href="/proof" className="underline">The proof</Link> shows the crews and side wallets that
        cleared the evidence bar.
      </p>
    </div>
  );
}
