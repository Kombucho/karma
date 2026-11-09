import Link from "next/link";
import { reportsForMint, reportName, roleLabel, sleuthDate } from "@/lib/karma/sleuth-attributions";

/**
 * Sleuth reports that name this mint. Rendered with the page, before the holder scan.
 * A report here is what the source alleges. It does not confirm a wallet and it does not move the grade.
 */
const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;

export default function CoinSleuth({ mint }: { mint: string }) {
  const reports = reportsForMint(mint);
  if (!reports.length) return null;
  return (
    <section className="mb-3 border-2 border-amber-400/80 bg-amber-500/15 px-4 py-3">
      <p className="silk text-[10px] tracking-[0.1em] text-amber-400">SLEUTH REPORTS · THIS COIN · NOT CONFIRMED · NOT IN THE GRADE</p>
      {reports.map((r) => (
        <article key={r.id} className="mt-2">
          <p className="text-sm text-zinc-100">
            <a href={r.source_url} target="_blank" rel="noopener noreferrer" className="font-bold underline">
              Source: {r.source}
            </a>
            <span className="text-zinc-500"> · {sleuthDate(r.date)} · </span>
            <span className="silk text-[10px] tracking-[0.08em] text-amber-400">{r.confidence} confidence</span>
            <span className="text-zinc-500"> · {reportName(r)}</span>
          </p>
          <p className="mt-1 text-sm leading-relaxed text-zinc-200">{r.allegation}</p>
          {r.wallets.length ? (
            <ul className="mt-2 space-y-1 text-xs text-zinc-300">
              {r.wallets.map((w) => (
                <li key={w.address} className="flex flex-wrap items-baseline gap-x-2">
                  <span className="silk text-[9px] tracking-[0.08em] text-zinc-500">{roleLabel(w.role)}</span>
                  <Link href={`/w/${w.address}`} className="font-mono text-zinc-100 hover:underline">{short(w.address)}</Link>
                  <span className="text-zinc-500">
                    address exists · not confirmed
                    {w.resolution_label ? ` · ${w.resolution_label}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-xs text-zinc-500">No full address in this report was verified, so none is listed.</p>
          )}
        </article>
      ))}
      <p className="mt-2 text-[11px] text-zinc-500">
        This is what the source alleges, not Karma&apos;s finding. These wallets are not confirmed and are not part of the grade.{" "}
        <Link href="/glossary#sleuth-report" className="underline">Sleuth report</Link>
      </p>
    </section>
  );
}
