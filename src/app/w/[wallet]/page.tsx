import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Receipts from "./Receipts";
import CallTimeline from "./CallTimeline";
import ShareButtons from "./ShareButtons";
import WalletLiveCard from "@/components/trading-card/WalletLiveCard";
import TradingCard from "@/components/trading-card/TradingCard";
import LiveCallouts from "./LiveCallouts";
import DevCard from "./DevCard";
import SeenInCoins from "./SeenInCoins";
import Avatar from "../../Avatar";
import { xFromBio } from "@/lib/karma/sources/pump-profile";
import SeenBefore from "./SeenBefore";
import Relations from "./Relations";
import SleuthReports from "./SleuthReports";
import { SecondLegOnWallet } from "@/components/SecondLegStudy";
import { PROTOCOL_ACCOUNTS } from "@/lib/karma/constants";
import {
  tradesOnFomo,
  BASE58_ADDRESS,
  getLatestWalletReport,
  identityFor,
  sybilFor,
  terminalsSeed,
  type SybilMembership,
  type TokenReceipt,
} from "@/lib/karma/data";
import { isTraderRecord, provisionalRead } from "@/lib/karma/engine/rules";
import { needsRescore } from "@/lib/karma/callouts";
import { GRADE_STYLE, avatarUrlFor, mult, pct, rate, shortWallet, tokenOutcome } from "@/lib/karma/grade-ui";
import { callerCard } from "@/lib/karma/cards/model";
import { callerShareText } from "@/lib/karma/cards/share-text";
import { tradingWalletFromReport } from "@/lib/karma/cards/trading/wallet";
import { getRelations } from "@/lib/karma/relations";
import { TRUST_TRADER, TRUST_V5 } from "@/lib/karma/scoring.config";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ wallet: string }>;
}): Promise<Metadata> {
  const { wallet } = await params;
  const report = await getLatestWalletReport(wallet);
  const who = report?.handle ? `@${report.handle}` : shortWallet(wallet);
  const t = report?.trust;
  const title = t ? `${who} — Karma ${t.karma}/100, grade ${t.grade} (${GRADE_STYLE[t.grade].title})` : `${who} — Karma`;
  // Only graded callers belong in search; a wallet with no grade is a page nobody searches for.
  return { title, description: t?.verdict ?? "On-chain reputation for Solana callers.", ...(t ? {} : { robots: { index: false, follow: false } }) };
}

export default async function CardPage({
  params,
}: {
  params: Promise<{ wallet: string }>;
}) {
  const { wallet } = await params;
  if (!BASE58_ADDRESS.test(wallet)) notFound();
  if (PROTOCOL_ACCOUNTS[wallet]) return <ProtocolAccount wallet={wallet} label={PROTOCOL_ACCOUNTS[wallet]} />;

  const report = await getLatestWalletReport(wallet);
  const identity = identityFor(wallet);
  // The X handle the wallet linked through pump.fun's own sign-in wins: it's declared, not guessed.
  // Trust order: X linked through pump.fun's sign-in, then an X handle written in the bio (self-reported), then the
  // seed/report handle, then the pump.fun username (named on pump.fun, no X).
  const xHandle = report?.identity?.x_username ?? null;
  const bioX = xHandle ? null : report?.identity?.x_in_bio ?? xFromBio(report?.identity?.bio);
  const pumpName = report?.identity?.username ?? null;
  const handle = xHandle ?? bioX ?? report?.handle ?? identity?.handle ?? pumpName ?? null;
  const handleSource: "x" | "bio" | "seed" | "pump" | null = xHandle ? "x" : bioX ? "bio" : report?.handle || identity?.handle ? "seed" : pumpName ? "pump" : null;
  const avatar = report?.identity?.avatar_url ?? null;
  const sybil = sybilFor(wallet);
  const fomoTrader = tradesOnFomo(wallet) || report?.venue === "fomo";
  // Reach from the pump.fun profile (enrich-identities). Validation block covers every scored
  // caller; kols.json is the fallback for seed-listed ones. Never touches the grade.
  const reach = report?.identity?.followers ?? identity?.followers ?? null;
  const relatedRows = (await getRelations([wallet])).get(wallet);
  const relatedCount = relatedRows ? relatedRows.length : null;
  if (!report) {
    return (
      <Shell fomo={fomoTrader} handle={handle} handleSource={handleSource} xLinked={!!xHandle} avatar={avatar} wallet={wallet} source={identity?.source_url} sybil={sybil} followers={reach} live="first">
        <WalletLiveCard wallet={wallet} relatedCount={relatedCount} />
        <SeenInCoins wallet={wallet} />
      </Shell>
    );
  }

  const stale = needsRescore(report);
  const scored = report.tokens.filter((t) => t.status === "scored");
  // No public callouts: the wallet's own buys were graded as its calls (social-trading apps push every buy).
  const apes = report.kind === "apes";
  const fomo = apes && report.venue === "fomo";
  const onFomo = Number(report.scan?.on_fomo ?? 0);
  // Graded as a trader (what copying their buys and sells did), not on a 24h hold.
  const trader = isTraderRecord(scored);

  // ── No score. v3 has no UNPROVEN cliff — shrinkage lets a thin record be scored honestly
  // with a wide band — so the only wallets without a grade are ones with essentially no
  // public record at all. Say which of the two it is, never guess. ──
  if (!report.trust) {
    const pending = (report as { pending?: { unpriced: number; settled: number } }).pending;
    const reason = pending
      ? `Prices for ${pending.unpriced} of ${pending.settled} settled calls haven't loaded yet. The ones missing are mostly coins that died, so a letter from the rest would look better than this caller is. The next look fills them in.`
      : (report.scan?.callouts ?? 0) === 0
        ? "No public pump.fun calls, and no pump.fun buys to grade in its place."
        : apes
          ? `No public calls, so we grade their buys: only ${scored.length} settled so far. Too thin to read, so we don't pretend.`
          : `Only ${scored.length} settled call${scored.length === 1 ? "" : "s"} on record. Too thin to read, so we don't pretend.`;
    return (
      <Shell fomo={fomoTrader} handle={handle} handleSource={handleSource} xLinked={!!xHandle} avatar={avatar} wallet={wallet} source={identity?.source_url} sybil={sybil} followers={reach} live={stale ? "refresh" : null}>
        <div className="px-6 py-8">
          <div className="flex items-center gap-4">
            <span className="grid h-16 w-16 place-items-center rounded-xl bg-white/5 text-3xl font-bold text-zinc-500 ring-1 ring-white/10">
              ?
            </span>
            <div>
              <p className="text-2xl font-bold text-zinc-300">{pending ? "GRADE PENDING" : "TOO THIN TO CALL"}</p>
              <p className="text-sm text-zinc-500">{reason}</p>
            </div>
          </div>
          {scored.length ? (
            <div className="mt-6">
              <Sparkline tokens={scored} />
            </div>
          ) : null}
        </div>
        <div className="border-t-2" style={{ borderColor: "#2a2823" }}>
          <WalletLiveCard wallet={wallet} relatedCount={relatedCount} />
        </div>
        <Receipts tokens={report.tokens} pump={report.kind !== "apes"} />
        <SeenInCoins wallet={wallet} />
      </Shell>
    );
  }

  const t = report.trust!;
  const grade = t.grade;
  const card = callerCard({ handle, wallet, trust: t, tokens: report.tokens, basis: fomo ? "fomo" : apes ? "apes" : "calls" });
  // Share text in plain counts, picked from what this record actually says (see callerShareText).
  const shareText = callerShareText({
    who: shortWallet(wallet),
    grade,
    karma: t.karma,
    unit: fomo ? "Fomo calls" : apes ? "buys" : "calls",
    counts: card.counts!,
  });


  return (
    <Shell fomo={fomoTrader} handle={handle} handleSource={handleSource} xLinked={!!xHandle} avatar={avatar} wallet={wallet} source={identity?.source_url} sybil={sybil} followers={reach} live={stale ? "refresh" : null}>
      {apes ? (
        <p className="silk border-b-2 bg-white/[0.04] px-6 py-2 text-[10px] tracking-[0.1em] text-zinc-400" style={{ borderColor: "#2a2823" }}>
          {fomo
            ? `GRADED ON HOW THEY TRADE · ${onFomo} OF ${report.tokens.length} BUYS PLACED ON FOMO, WHERE EVERY BUY AND SELL GOES OUT TO PEOPLE WHO COPY IT`
            : "GRADED ON HOW THEY TRADE · NO PUBLIC CALLOUTS, SO THE READ IS WHAT COPYING THEIR BUYS AND SELLS DID"}
        </p>
      ) : null}
      <div id="karma-wallet-card" className="flex justify-center px-4 py-4">
        <TradingCard model={tradingWalletFromReport(report, relatedCount)!} theme="dark" />
      </div>
      {/* data-share-end: the shared card image stops here (ShareButtons skips every later sibling). */}
      <p data-share-end className="border-b-2 px-6 py-2 text-center text-[11px] text-zinc-400" style={{ borderColor: "#2a2823" }}>
        {trader ? (
          <>
            Most traders flip into their copiers on {rate(TRUST_TRADER.sold.p)} of buys, and copying them in and out loses money on {rate(TRUST_TRADER.bad.p)}.
            The letter weighs both, and neither rescues the other: did they flip into you, and what did copying their buys and sells do to your money.{" "}
          </>
        ) : (
          <>
            Most callers sell into their followers on {rate(TRUST_V5.sold.p)} of calls, and {rate(TRUST_V5.bad.p)} of calls cost followers money.
            The letter weighs both, and neither rescues the other: did they sell into you, and what did following them do to your money.{" "}
          </>
        )}
        <Link href="/methodology" className="underline hover:text-foreground">How the grade is built</Link>
        {" · "}
        <a href={`/api/card/caller/${wallet}`} className="underline hover:text-foreground">card image</a>
      </p>
      {(() => {
        const fr = terminalsSeed()?.callers.find((c) => c.caller === wallet && c.top && c.top.share >= 0.3);
        return fr ? (
          <p className="border-b-2 px-6 py-2 text-[11px] text-zinc-400" style={{ borderColor: "#2a2823" }}>
            <span className="silk mr-2 text-[9px] tracking-[0.1em] text-zinc-500">FRONT-RUN BY</span>
            {Math.round(fr.top!.share * 100)}% of the {fr.traders} wallets that bought before their calls and sold into
            them trade through {fr.top!.label}. <Link href="/proof" className="underline">the platforms</Link>
          </p>
        ) : null;
      })()}

      {/* Calls too fresh to score, read off the 1h price. Never counted in the grade. */}
      {(() => {
        const nowS = Math.floor(Date.now() / 1000);
        const fresh = report.tokens
          .map((tk) => ({ tk, p: provisionalRead(tk, nowS) }))
          .filter((x) => x.p !== null);
        if (!fresh.length) return null;
        const style = { collapsing: "text-red-400", running: "text-green-400", flat: "text-zinc-400" } as const;
        const word = { collapsing: "collapsing", running: "running", flat: "flat" } as const;
        return (
          <div className="border-b-2 px-6 py-4" style={{ borderColor: "#2a2823" }}>
            <div className="flex items-baseline justify-between gap-3">
              <p className="silk text-[10px] tracking-[0.1em] text-zinc-500">
                CALLED IN THE LAST 24H — PROVISIONAL
              </p>
              <span className="text-xs text-zinc-600">not in the grade</span>
            </div>
            <div className="mt-2 flex flex-wrap gap-2">
              {fresh.map(({ tk, p }) => (
                <span key={tk.mint} className="border-2 px-2 py-1 text-xs" style={{ borderColor: "#2a2823" }}>
                  <span className="text-zinc-300">{tk.symbol || `${tk.mint.slice(0, 4)}…`}</span>{" "}
                  <span className={style[p!.read!]}>{word[p!.read!]}</span>{" "}
                  <span className="tnum text-zinc-600">{p!.ageHours.toFixed(0)}h</span>
                </span>
              ))}
            </div>
            <p className="mt-2 text-[11px] leading-relaxed text-zinc-600">
              A 1h read, worth less than a settled one: it agrees with the final verdict 58% of
              the time, because at an hour a dip and a death look alike. These upgrade to real
              calls once 24h closes.
            </p>
          </div>
        );
      })()}

      <CallTimeline tokens={report.tokens} />

      <Receipts tokens={report.tokens} pump={report.kind !== "apes"} />

      <div className="border-t-2 px-6 py-5" style={{ borderColor: "#2a2823" }}>
        <ShareButtons text={shareText} wallet={wallet} target="karma-wallet-card" />
        <p className="mt-3 text-center text-[11px] text-zinc-600">
          Scored {new Date(t.as_of * 1000).toISOString().slice(0, 10)} · {report.kind === "apes" ? "from on-chain history" : "callouts: data from pump.fun"}
        </p>
      </div>
    </Shell>
  );
}

/** A program's account, not a person's wallet: named, never graded. */
function ProtocolAccount({ wallet, label }: { wallet: string; label: string }) {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10">
      <div className="mb-3 border-2 border-zinc-500/60 bg-white/[0.04] px-4 py-3">
        <p className="silk text-[10px] tracking-[0.1em] text-zinc-400">NOT A WALLET · {label.toUpperCase()}</p>
        <p className="mt-1 break-all text-sm text-zinc-200">{wallet}</p>
        <p className="mt-1 text-[11px] text-zinc-500">
          This address belongs to a program, not a person. It shows up inside other people&apos;s trades, so it can look like
          a buyer in many coins. Karma doesn&apos;t grade it.{" "}
          <a className="underline" href={`https://solscan.io/account/${wallet}`} target="_blank" rel="noreferrer">
            Solscan
          </a>
        </p>
      </div>
    </main>
  );
}

// ── layout shell ───────────────────────────────────────────────────────────────

function SybilBanner({ sybil }: { sybil: SybilMembership }) {
  const role =
    sybil.role === "deployer"
      ? "This wallet DEPLOYED a manufactured holder farm"
      : sybil.role === "funder"
        ? "This wallet FUNDED a manufactured holder bundle"
        : `This wallet is a puppet in a manufactured holder farm`;
  return (
    <div className="mb-3 border-2 border-red-500/60 bg-red-500/10 px-4 py-3">
      <p className="silk text-[10px] tracking-[0.1em] text-red-500">⚑ SYBIL FLAG · SEPARATE FROM THE GRADE</p>
      <p className="mt-1 text-sm text-zinc-200">
        {role}
        {sybil.coin_symbol ? ` on $${sybil.coin_symbol}` : ""}. {sybil.evidence}.
      </p>
      <p className="mt-1 text-[11px] text-zinc-500">
        A manufactured wallet has no audience to dump on, so the karma grade can&apos;t speak to this. The flag does.
      </p>
    </div>
  );
}

function Shell({
  fomo,
  handle,
  handleSource,
  xLinked,
  avatar,
  wallet,
  source,
  sybil,
  followers,
  live,
  children,
}: {
  /** Their buys go through Fomo (its gas relayer pays for them): copy-traders there follow every buy. */
  fomo?: boolean;
  handle: string | null;
  /** Where the handle came from: X linked on pump.fun, X in the bio, the seed list, or only a pump.fun username. */
  handleSource?: "x" | "bio" | "seed" | "pump" | null;
  /** The handle is the X account linked on the wallet's pump.fun profile. */
  xLinked?: boolean;
  /** pump.fun profile picture; the X avatar (unavatar) is the fallback, then the frog. */
  avatar?: string | null;
  wallet: string;
  source?: string | null;
  sybil?: SybilMembership | null;
  followers?: number | null;
  /** Score callouts live: "first" (no report yet) or "refresh" (stale). Same slot in every branch, so the
   *  running loop survives the page re-rendering from one branch into another between rounds. */
  live?: "first" | "refresh" | null;
  children: React.ReactNode;
}) {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10">
      {/* #karma-share: identity row + the card's top half is what "Share on X" turns into an image. */}
      <div id="karma-share">
      <div className="mb-3 flex items-center justify-between text-sm">
        <div className="flex items-center gap-3">
          <Avatar src={avatar ?? (handleSource === "pump" ? null : avatarUrlFor(handle)) ?? (fomo ? "/fomo.png" : null)} alt={handle ? `@${handle}` : fomo ? "Fomo wallet" : "unlinked wallet"} size={44} />
          <span className="silk text-base font-bold">
            {handle ? (handleSource === "pump" ? handle : `@${handle}`) : fomo ? "Fomo wallet" : "Unlinked wallet"}
          </span>
          {fomo && handle ? (
            <span className="silk shrink-0 border border-current px-1.5 py-0.5 text-[9px] tracking-[0.1em] text-fuchsia-400" title="Their buys are placed on Fomo (paid by Fomo's gas relayer), where followers copy every trade">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/fomo.png" alt="" width={12} height={12} className="mr-1 inline-block align-[-2px]" />
              ON FOMO
            </span>
          ) : null}
          {followers ? (
            <span className="silk shrink-0 text-xs font-bold text-zinc-400">
              {followers.toLocaleString()} followers on pump.fun
            </span>
          ) : null}
          <a
            href={`https://solscan.io/account/${wallet}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-mono text-xs text-zinc-500 hover:text-zinc-300"
          >
            {shortWallet(wallet)}
          </a>
        </div>
        {source ? (
          <a
            href={source}
            target="_blank"
            rel="noopener noreferrer"
            data-share-skip
            className="text-xs text-zinc-500 hover:text-zinc-300"
          >
            source ↗
          </a>
        ) : handleSource === "bio" && handle ? (
          <a
            href={`https://x.com/${handle}`}
            target="_blank"
            rel="noopener noreferrer"
            data-share-skip
            className="text-xs text-zinc-500 hover:text-zinc-300"
            title="This X account is written in the wallet's pump.fun bio: self-reported, not verified by pump.fun's X sign-in"
          >
            X, from their pump.fun bio ↗
          </a>
        ) : handleSource === "pump" && handle ? (
          <a
            href={`https://pump.fun/profile/${wallet}`}
            target="_blank"
            rel="noopener noreferrer"
            data-share-skip
            className="text-xs text-zinc-500 hover:text-zinc-300"
            title="Named on pump.fun; no X account linked"
          >
            on pump.fun, no X linked ↗
          </a>
        ) : xLinked && handle ? (
          <a
            href={`https://x.com/${handle}`}
            target="_blank"
            rel="noopener noreferrer"
            data-share-skip
            className="text-xs text-zinc-500 hover:text-zinc-300"
            title="This X account is linked to the wallet on its pump.fun profile"
          >
            X, linked on pump.fun ↗
          </a>
        ) : fomo ? (
          <span
            data-share-skip
            className="text-xs text-fuchsia-400/80"
            title="Fomo doesn't publish its traders' wallets, so no public handle is tied to this one. Its buys are placed on Fomo (paid by Fomo's gas relayer)."
          >
            undoxxed: Fomo hides who trades it
          </span>
        ) : (
          <span data-share-skip className="text-xs text-amber-500/70">verify this is their trading wallet</span>
        )}
      </div>

      {sybil ? <SybilBanner sybil={sybil} /> : null}
      <SleuthReports wallet={wallet} handle={handle} />
      <SecondLegOnWallet wallet={wallet} />
      <SeenBefore wallet={wallet} />
      <Relations wallet={wallet} />

      {/* The card itself: dark receipt on the paper page, hard 3px rule, nothing rounded. */}
      <div className="kcard overflow-hidden">
        <div className="kcard-bar silk flex items-center justify-between gap-3 px-3.5 py-2.5 text-[9px] tracking-[0.14em] text-zinc-600">
          <span className="text-background">KARMA CARD</span>
          <span>RECEIPTS, NOT VIBES</span>
        </div>
        {live ? <LiveCallouts key={wallet} wallet={wallet} mode={live} /> : null}
        {children}
      </div>
      </div>

      {/* Dev Karma: only renders for wallets that have launched pump.fun coins. Outside #karma-share on purpose. */}
      <div className="mt-5">
        <DevCard wallet={wallet} />
      </div>

      <p className="mt-4 text-center text-xs text-zinc-600">
        reads on-chain behaviour, not an accusation of fraud.{" "}
        <Link href="/methodology" className="underline hover:text-zinc-400">
          How grades work
        </Link>
      </p>
    </main>
  );
}

function Sparkline({ tokens }: { tokens: TokenReceipt[] }) {
  const ordered = [...tokens].sort((a, b) => (a.entry_time ?? 0) - (b.entry_time ?? 0));
  if (!ordered.length) return <p className="text-sm text-zinc-600">No scored calls.</p>;
  return (
    <div className="flex items-end gap-1">
      {ordered.map((t) => {
        const out = tokenOutcome(t);
        // Bar height encodes the upside that was on the table (peak multiple), clamped.
        const mag = Math.min(1, ((t.copy_peak_multiple ?? 1) - 1) / 3);
        const h = 8 + Math.round(mag * 32);
        const label = t.symbol || `${t.mint.slice(0, 4)}…`;
        return (
          <div
            key={t.mint}
            title={`${label}: peak ${mult(t.copy_peak_multiple)}, 24h ${pct(t.copy_return_24h)} — ${out.word}`}
            className={`w-2.5 rounded-sm ${out.dot}`}
            style={{ height: `${h}px` }}
          />
        );
      })}
    </div>
  );
}

