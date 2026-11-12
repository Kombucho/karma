import Link from "next/link";
import { identityFor } from "@/lib/karma/data";
import {
  primaryWallet,
  relatedReports,
  reportLinks,
  reportName,
  reportsFor,
  roleLabel,
  sleuthDate,
  splitList,
  type SleuthReport,
  type SleuthUnresolved,
  type SleuthWallet,
} from "@/lib/karma/sleuth-attributions";

/**
 * What a named sleuth alleges about this wallet or this handle. Separate from the grade and from
 * confirmed caller wallets: a full address here exists on-chain, and that is all Karma checked.
 */
const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;
const norm = (h: string | null | undefined) => h?.replace(/^@/, "").toLowerCase() ?? "";
/** Enough to see the shape of a crew. The rest stay one click away, however long the list gets. */
const WALLETS_SHOWN = 8;
const RELATED_SHOWN = 8;

function groupUnresolved(notes: SleuthUnresolved[]): Array<{ role: string; notes: SleuthUnresolved[] }> {
  const order: string[] = [];
  const by = new Map<string, SleuthUnresolved[]>();
  for (const n of notes) {
    if (!by.has(n.role)) {
      order.push(n.role);
      by.set(n.role, []);
    }
    by.get(n.role)!.push(n);
  }
  return order.map((role) => ({ role, notes: by.get(role)! }));
}

function pageLine(r: SleuthReport, wallet: string): string {
  const here = (r.wallets ?? []).find((w) => w.address === wallet);
  const seed = identityFor(wallet);
  const who = reportName(r);
  if (here && seed?.verified && norm(seed.handle) === norm(r.handles[0])) {
    return `This page is the wallet Karma already lists for ${who}, from the pump.fun profile that links that account. That listing is separate from this report. The other addresses are not confirmed as theirs, and they are not scored as this wallet.`;
  }
  if (here) {
    const role = roleLabel(here.role);
    const how = here.resolution_label ? `${here.resolution_label}. ` : `${r.source} names this page's address (${role}). `;
    const roleBit = here.resolution_label ? `${r.source} alleges the role (${role}). ` : "";
    return `${how}${roleBit}Karma has not confirmed it from the account itself. It is not merged into a caller's confirmed wallets, and it is not scored as anyone else's wallet.`;
  }
  return `This page's wallet is not one of the addresses below. Those addresses are what ${r.source} alleges about ${who}. They are not confirmed wallets.`;
}

function WalletList({ wallets, page, source }: { wallets: SleuthWallet[]; page: string; source: string }) {
  if (!wallets.length) return null;
  const { shown, rest } = splitList(wallets, WALLETS_SHOWN);
  const row = (w: SleuthWallet) => (
    <li key={w.address} className="flex flex-wrap items-baseline gap-x-2">
      <span className="silk text-[9px] tracking-[0.08em] text-zinc-500">{roleLabel(w.role)}</span>
      <Link href={`/w/${w.address}`} className="font-mono text-zinc-100 hover:underline">
        {w.address === page ? "this page" : short(w.address)}
      </Link>
      <a href={`https://solscan.io/account/${w.address}`} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted">
        solscan
      </a>
      <span className="text-zinc-500">
        address exists · not confirmed by this report
        {w.resolution_label ? ` · ${w.resolution_label}${w.resolution_method ? ` (${w.resolution_method})` : ""}` : w.labels.length ? ` · ${source} label: ${w.labels.join(", ")}` : ""}
      </span>
    </li>
  );
  return (
    <div className="mt-2">
      <ul className="space-y-1 text-xs text-zinc-300">{shown.map(row)}</ul>
      {rest.length ? (
        <details className="mt-1">
          <summary className="cursor-pointer text-xs text-zinc-400">{rest.length} more addresses in this report</summary>
          <ul className="mt-1 space-y-1 text-xs text-zinc-300">{rest.map(row)}</ul>
        </details>
      ) : null}
    </div>
  );
}

function Report({ r, wallet }: { r: SleuthReport; wallet: string }) {
  const who = reportName(r);
  const unresolved = groupUnresolved(r.unresolved ?? []);
  const coins = r.coins ?? [];
  const links = reportLinks(r);
  return (
    <article className="mt-3 border-t border-amber-400/40 pt-3 first:mt-2 first:border-t-0 first:pt-0">
      <p className="text-sm text-zinc-100">
        <a href={r.source_url} target="_blank" rel="noopener noreferrer" className="font-bold underline">
          Source: {r.source}
        </a>
        <span className="text-zinc-500"> · {sleuthDate(r.date)} · </span>
        <span className="silk text-[10px] tracking-[0.08em] text-amber-400">{r.confidence} confidence</span>
        <span className="text-zinc-500"> · {who}</span>
      </p>
      <p className="mt-1 text-[11px] text-zinc-500">{r.confidence_why}</p>
      <p className="mt-2 text-sm leading-relaxed text-zinc-200">{r.allegation}</p>
      <p className="mt-2 text-xs leading-relaxed text-zinc-400">{pageLine(r, wallet)}</p>
      {r.series_note ? <p className="mt-1 text-xs text-zinc-500">{r.series_note}</p> : null}
      {r.lead_credited ? <p className="mt-1 text-xs text-zinc-500">{r.source} credits the lead to {r.lead_credited}.</p> : null}

      {(r.figures ?? []).length ? (
        <div className="mt-2">
          <p className="silk text-[9px] tracking-[0.08em] text-amber-400">Figures are from {r.source}, not Karma</p>
          <ul className="mt-1 space-y-0.5 text-xs text-zinc-300">
            {(r.figures ?? []).map((f) => (
              <li key={f.label}>
                {f.label}: <span className="text-zinc-100">{f.display}</span>
                <span className="text-zinc-500"> · {f.source} figure</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <WalletList wallets={r.wallets ?? []} page={wallet} source={r.source} />

      {coins.length ? (
        <p className="mt-2 text-xs text-zinc-400">
          {r.source} names{" "}
          {coins.map((c, i) => (
            <span key={`${c.ticker}${c.mint ?? ""}`}>
              {i ? ", " : ""}
              {c.mint ? (
                <Link href={`/coin/${c.mint}`} className="underline">${c.ticker}</Link>
              ) : c.map_url ? (
                <a href={c.map_url} target="_blank" rel="noopener noreferrer" className="underline">
                  ${c.ticker}
                </a>
              ) : (
                <span>${c.ticker}</span>
              )}
            </span>
          ))}
          {coins.some((c) => !c.mint) ? ". A ticker with no mint in the report is not linked to a coin." : "."}
        </p>
      ) : null}

      {links.length ? (
        <p className="mt-1 text-xs text-zinc-500">
          {links.map((l) => (
            <a key={l.url} href={l.url} target="_blank" rel="noopener noreferrer" className="mr-3 underline">
              {l.label}
            </a>
          ))}
        </p>
      ) : null}

      {r.corroboration?.map((c) => (
        <p key={c.url} className="mt-2 text-xs text-zinc-400">
          Also reported by{" "}
          <a href={c.url} target="_blank" rel="noopener noreferrer" className="underline">
            {c.source}
          </a>
          . {c.note}
        </p>
      ))}

      {unresolved.length ? (
        <details className="mt-2">
          <summary className="cursor-pointer text-xs text-zinc-400">
            {unresolved.length} unresolved note{unresolved.length === 1 ? "" : "s"} — prefixes and counts, not addresses
          </summary>
          <ul className="mt-1 space-y-1 text-xs text-zinc-500">
            {unresolved.map((g) => (
              <li key={g.role}>
                <span className="text-zinc-400">{roleLabel(g.role)}{g.notes.some((n) => n.prefix) ? " prefixes" : ""}: </span>
                {g.notes.map((n) => n.prefix).filter(Boolean).join(", ")}
                {g.notes.some((n) => n.prefix) ? " — not stored as wallets." : ""}
                {g.notes.filter((n) => !n.prefix || /unnamed/i.test(n.note)).map((n) => (
                  <span key={n.note} className="block">{n.note}</span>
                ))}
              </li>
            ))}
          </ul>
        </details>
      ) : null}

      {r.response ? (
        <div className="mt-2 text-xs text-zinc-400">
          <p>{r.response.note}</p>
          {r.response.third_party?.map((t) => (
            <p key={t.url} className="mt-1">
              Reply from{" "}
              <a href={t.url} target="_blank" rel="noopener noreferrer" className="underline">
                {t.handle}
              </a>{" "}
              ({sleuthDate(t.date)}), not a finding: <span className="whitespace-pre-wrap text-zinc-300">&ldquo;{t.text}&rdquo;</span>
            </p>
          ))}
        </div>
      ) : null}
    </article>
  );
}

export default function SleuthReports({ wallet, handle }: { wallet: string; handle: string | null }) {
  const reports = reportsFor(wallet, handle);
  if (!reports.length) return null;
  const related = relatedReports(reports);
  const { shown: relatedShown, rest: relatedRest } = splitList(related, RELATED_SHOWN);
  const relatedRow = (r: SleuthReport) => {
    const w = primaryWallet(r);
    return (
      <li key={r.id}>
        <span className="text-zinc-500">{r.source}: </span>
        {w ? (
          <Link href={`/w/${w}`} className="text-zinc-100 hover:underline">
            {reportName(r)}
          </Link>
        ) : (
          reportName(r)
        )}
        <span className="silk text-[9px] tracking-[0.08em] text-amber-400"> · {r.confidence}</span>
        <span> · {sleuthDate(r.date)} · </span>
        <a href={r.source_url} target="_blank" rel="noopener noreferrer" className="underline">
          source
        </a>
        {r.series_note ? <span className="mt-0.5 block text-[11px] text-zinc-500">{r.series_note}</span> : null}
      </li>
    );
  };
  return (
    <section data-share-skip className="mb-3 border-2 border-amber-400/80 bg-amber-500/15 px-4 py-3">
      <p className="silk text-[10px] tracking-[0.1em] text-amber-400">SLEUTH REPORTS · CREW · NOT CONFIRMED · NOT IN THE GRADE</p>
      {reports.map((r) => (
        <Report key={r.id} r={r} wallet={wallet} />
      ))}
      {related.length ? (
        <div className="mt-3 border-t border-amber-400/40 pt-2">
          <p className="silk text-[9px] tracking-[0.08em] text-zinc-500">OTHER CREWS IN THIS SERIES</p>
          <ul className="mt-1 space-y-1 text-xs text-zinc-400">{relatedShown.map(relatedRow)}</ul>
          {relatedRest.length ? (
            <details className="mt-1">
              <summary className="cursor-pointer text-xs text-zinc-400">{relatedRest.length} more crews in this series</summary>
              <ul className="mt-1 space-y-1 text-xs text-zinc-400">{relatedRest.map(relatedRow)}</ul>
            </details>
          ) : null}
          <p className="mt-1 text-[11px] text-zinc-500">Listed together because the reports share a series. What a source did or did not allege is in that report, not assumed across the series.</p>
        </div>
      ) : null}
      <p className="mt-2 text-[11px] text-zinc-500">
        This is what the source alleges, not Karma&apos;s finding of a crime. A wallet is confirmed only with proof from the account itself.{" "}
        <Link href="/glossary#sleuth-report" className="underline">
          Sleuth report
        </Link>
      </p>
    </section>
  );
}
