import Link from "next/link";
import Explain from "@/app/coin/[mint]/Explain";
import { shortWallet } from "@/lib/karma/grade-ui";
import {
  groupRate,
  groupsForMint,
  groupsForWallet,
  hitLabel,
  memberOf,
  ownRecord,
  secondLegStudy,
  type StudyGroup,
  type StudyVerdict,
} from "@/lib/karma/second-leg";

/**
 * The second-leg clusters, on the coin's holder read and on a member or funder wallet.
 * Paper and ink, not the amber sleuth box and not the caller card. A behavioural read Karma did itself.
 */

const VERDICT_WORD: Record<StudyVerdict, string> = { solid: "SOLID", suggestive: "SUGGESTIVE", noise: "NOISE" };

function Stamp({ k, v }: { k: string; v: StudyVerdict }) {
  const tone = v === "noise" ? "border-zinc-600 text-zinc-500" : v === "suggestive" ? "border-amber-400 text-amber-400" : "border-foreground text-foreground";
  return <span className={`silk border px-1.5 py-0.5 text-[9px] tracking-[0.08em] ${tone}`}>{k} · {VERDICT_WORD[v]}</span>;
}

function Addr({ address, here }: { address: string; here?: boolean }) {
  return (
    <Link href={`/w/${address}`} className="font-mono text-zinc-100 underline decoration-dotted underline-offset-2 hover:text-foreground" title={address}>
      {here ? "this page" : shortWallet(address)}
    </Link>
  );
}

function GroupCard({ group, mint, wallet }: { group: StudyGroup; mint?: string; wallet?: string }) {
  const study = secondLegStudy();
  const here = mint ? group.coins_entered.includes(mint) : false;
  const who = wallet ? (memberOf(group, wallet) ? "member" : "funder") : null;
  const funders = [...new Set(group.members.map((m) => m.funder))];
  return (
    <article className="mt-3 border-t border-foreground/15 pt-3 first:mt-0 first:border-t-0 first:pt-0" data-second-leg-group={group.id}>
      <p className="text-sm leading-relaxed text-zinc-100">{group.line}</p>
      <p className="mt-1 text-sm text-zinc-200">
        <span className="tnum font-bold">{groupRate(group)}</span>
        <span className="text-zinc-500"> second-leg coins, against a base rate of {hitLabel(study.base.second_leg, study.base.coins)}.</span>
      </p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Stamp k="RELATED WALLETS" v={group.related} />
        <Stamp k="SECOND-LEG SIGNAL" v={group.second_leg} />
      </div>
      <p className="mt-2 text-xs leading-relaxed text-zinc-400">{group.summary}</p>
      <p className="mt-2 text-xs text-zinc-300">
        {group.shared_funder ? (
          <>
            Shared first funder <Addr address={group.shared_funder} here={wallet === group.shared_funder} />
            {who === "funder" ? <span className="text-zinc-500"> · this page paid their first SOL</span> : null}
          </>
        ) : (
          <>
            No shared first funder
            {funders.map((f) => (
              <span key={f}>
                {" · "}
                <Addr address={f} here={wallet === f} />
              </span>
            ))}
          </>
        )}
      </p>
      {here ? <p className="mt-1 text-xs text-zinc-500">This coin is one of the {group.coins_entered.length} they bought during the range.</p> : null}
      {who === "member" ? <p className="mt-1 text-xs text-zinc-500">This page is one of the wallets. The rate above is the group&apos;s, not this wallet&apos;s own tally.</p> : null}
      <ul className="mt-2 space-y-1 text-xs text-zinc-300">
        {group.members.map((m) => (
          <li key={m.address} className="flex flex-wrap items-baseline gap-x-2">
            <Addr address={m.address} here={wallet === m.address} />
            <a href={`https://solscan.io/account/${m.address}`} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted">
              solscan
            </a>
            <span className="text-zinc-500">own record {ownRecord(m)} · first SOL {m.funder_sol} from {shortWallet(m.funder)}</span>
          </li>
        ))}
      </ul>
      <details className="mt-2">
        <summary className="cursor-pointer text-xs text-zinc-500">
          {group.coins_entered.length} coins in the union{here ? " · includes this coin" : ""}
        </summary>
        <p className="mt-1 text-xs leading-relaxed text-zinc-400">
          {group.coins_entered.map((c, i) => (
            <span key={c}>
              {i ? ", " : ""}
              <Link href={`/coin/${c}`} className={`underline decoration-dotted ${c === mint ? "text-zinc-100" : ""}`}>
                {c === mint ? "this coin" : shortWallet(c)}
              </Link>
            </span>
          ))}
        </p>
      </details>
    </article>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const study = secondLegStudy();
  return (
    <section className="mb-3 border-2 border-foreground px-4 py-3" data-second-leg="study">
      <p className="silk text-[10px] tracking-[0.1em] text-zinc-500">RANGE CLUSTERS · KARMA&apos;S OWN READ · {study.date}</p>
      <Explain title="RANGE CLUSTERS" />
      <p className="text-[11px] leading-relaxed text-zinc-500">{study.label}</p>
      <p className="mt-2 text-sm leading-relaxed text-zinc-200">{study.overall.summary}</p>
      {children}
      <details className="mt-3">
        <summary className="cursor-pointer text-[11px] text-zinc-500">source, date, method</summary>
        <p className="mt-1 text-[11px] leading-relaxed text-zinc-500">
          {study.source} {study.method}
        </p>
      </details>
    </section>
  );
}

/** On a coin page: the clusters that bought this coin while it ranged, and the rest of the study beside them. */
export function SecondLegOnCoin({ mint }: { mint: string }) {
  const hit = groupsForMint(mint);
  if (!hit.length) return null;
  const rest = secondLegStudy().groups.filter((g) => !hit.includes(g));
  return (
    <Frame>
      {hit.map((g) => (
        <GroupCard key={g.id} group={g} mint={mint} />
      ))}
      {rest.length ? (
        <div className="mt-3 border-t border-foreground/15 pt-3">
          <p className="silk text-[9px] tracking-[0.08em] text-zinc-500">ALSO IN THIS STUDY · SO THIS CLUSTER IS NOT THE WHOLE RESULT</p>
          {rest.map((g) => (
            <GroupCard key={g.id} group={g} />
          ))}
        </div>
      ) : null}
    </Frame>
  );
}

/** On a wallet page: the cluster this address is in, or the one it funded. Outside the caller card. */
export function SecondLegOnWallet({ wallet }: { wallet: string }) {
  const groups = groupsForWallet(wallet);
  if (!groups.length) return null;
  return (
    <div data-share-skip>
      <Frame>
        {groups.map((g) => (
          <GroupCard key={g.id} group={g} wallet={wallet} />
        ))}
      </Frame>
    </div>
  );
}
