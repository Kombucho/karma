import type { Metadata } from "next";
import Link from "next/link";
import { TRUST_PRIORS, TRUST_V5 } from "@/lib/karma/scoring.config";

export const metadata: Metadata = {
  title: "How Karma works — Karma",
  description:
    "Every other tracker ranks Solana callers by profit, which rewards dumping on the people who copied you. Karma scores the opposite: whether following someone tends to hurt you.",
};

/**
 * The methodology page — the one-second pitch. Every number is read from TRUST_V5 (the frozen, measured
 * priors the grade itself uses: scripts/calibrate-v5.ts), so the page cannot drift from the model.
 */

const pc = (x: number, d = 0) => `${(x * 100).toFixed(d)}%`;

// Mirrors THE SCALE on src/app/page.tsx — same titles, same colours.
const SCALE = [
  ["S", "Chad", "text-green-400", "green", `rarely sells into you, and followers did clearly better than usual (${TRUST_V5.minCalls.S}+ settled calls)`],
  ["A", "Solid", "text-green-400", "green", `followers did better than usual (${TRUST_V5.minCalls.A}+ settled calls)`],
  ["B", "Fair", "text-lime-400", "lime", "about as good as a typical caller for the people who follow"],
  ["C", "Coinflip", "text-amber-400", "amber", `below typical for followers, or none of ${TRUST_V5.wipeoutCalls}+ calls could have doubled`],
  ["D", "Exit Liquidity", "text-orange-400", "orange", "sells into their followers more than most callers"],
  ["F", "Larper", "text-red-400", "red", "sells into their followers twice as often as most, or worse"],
] as const;

export default function MethodologyPage() {

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10">
      <p className="silk text-[10px] tracking-[0.08em]">▶ HOW KARMA WORKS</p>

      {/* 1 · THE MESSAGE — the whole argument, in one read. */}
      <section className="mt-3 border-2 border-foreground">
        <div className="silk bg-foreground px-3 py-2 text-[10px] tracking-[0.1em] text-background">
          THE MESSAGE
        </div>
        <div className="bg-background px-5 py-6">
          <h1 className="serif text-[clamp(22px,3.6vw,32px)] font-bold leading-tight">
            every other tracker ranks callers by{" "}
            <span className="text-green-400">profit</span>. that rewards the one thing that wrecks
            you.
          </h1>
          <p className="mt-4 serif text-[15px] leading-relaxed text-zinc-300">
            the fastest way to top a pnl board is to{" "}
            <strong className="rounded bg-red-500/10 px-1 font-bold text-red-500">
              sell into the people who copied you
            </strong>
            . so a profit board is a leaderboard of the callers most willing to dump on their own
            followers.
          </p>
          <p className="mt-3 serif text-[17px] font-bold leading-relaxed">
            karma scores the opposite thing:{" "}
            <span className="text-green-400">whether following someone tends to hurt you.</span>
          </p>
          <p className="mt-3 serif text-[14px] leading-relaxed text-zinc-400">
            pump.fun&apos;s callout rewards now pay callers when their followers profit. a payout can&apos;t show
            the other half: whether the caller sold into you. karma shows it call by call, each one tied to the
            transaction.
          </p>
        </div>
      </section>

      {/* 2 · HOW IT WORKS — 3-step flow. */}
      <p className="silk mt-8 text-[10px] tracking-[0.08em] text-zinc-500">HOW IT WORKS</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Step
          n="1"
          tint="green"
          head="read the chain"
          body="pull a caller's real on-chain history, every single call, no self-reported wins."
        />
        <Step
          n="2"
          tint="red"
          head="two questions, kept apart"
          body="did they sell into you? timed from their own trades against the moment they called. and what did following them do to your money? neither answer rescues the other."
        />
        <Step
          n="3"
          tint="green"
          head="a grade you can check"
          body="one letter, S to F, backed by the receipts. we grade ourselves too and publish the misses."
        />
      </div>

      {/* 3 · THE MARKET WE AUDITED — 3 big colored stat cards, read live. */}
      <p className="silk mt-8 text-[10px] tracking-[0.08em] text-zinc-500">
        THE MARKET WE AUDITED
      </p>
      {(
        <>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <Stat
              tint="red"
              v={pc(TRUST_V5.sold.p)}
              k="of calls, the caller sells into their own followers within 30 minutes"
            />
            <Stat
              tint="red"
              v={pc(TRUST_V5.bad.p)}
              k="of calls cost the follower money, or went nowhere"
            />
            <Stat
              tint="green"
              v={pc(TRUST_V5.win.p)}
              k="of calls ever offer a clean 2×"
            />
          </div>
          <div className="mt-3 ink-box px-4 py-3">
            <p className="serif text-[15px] leading-relaxed text-zinc-300">
              measured across{" "}
              <strong className="text-foreground">
                {TRUST_V5.corpus.wallets} callers and {TRUST_V5.corpus.calls.toLocaleString()} settled calls
              </strong>
              .
              read that and you want to call everyone a scammer.{" "}
              <strong className="text-foreground">don&apos;t.</strong> this is the asset class, not
              the crime. that&apos;s why we score against the market,{" "}
              <span className="rounded bg-green-500/10 px-1 font-bold text-green-400">
                never against zero
              </span>
              .
            </p>
          </div>
        </>
      )}

      {/* 4 · HOW IT SCORES — two axes, kept apart. */}
      <p className="silk mt-8 text-[10px] tracking-[0.08em] text-zinc-500">
        HOW IT SCORES — TWO QUESTIONS, NEITHER RESCUES THE OTHER
      </p>
      <div className="mt-3 space-y-3">
        <Sin
          tag="SOLD INTO YOU"
          weight="honesty — weighted heaviest, and it floors the letter on its own"
          body={`callers buy a minute or two before they post. we read their own trades: if half their bag is gone within 30 minutes of the call, at a profit, the people buying the call were their exit. a second wallet doesn't hide it: a wallet the caller sent SOL to, or gave its first SOL, that bought before the call and sold into it counts as the caller selling. ${pc(TRUST_V5.sold.p)} of calls look like that. it is the most consistent thing a caller does: the ones who do it keep doing it.`}
        />
        <Sin
          tag="YOUR MONEY"
          tint="amber"
          weight="money — bad calls against 2× shots"
          body={`a call is bad for you if you were down a day later, it rugged, or it went quiet: nobody traded after the call. a rug counts even if it pumped first: on a small coin the pump is usually the caller's own audience arriving. a 2× only counts if the coin didn't rug after it. ${pc(TRUST_V5.bad.p)} of calls are bad, ${pc(TRUST_V5.win.p)} offer a 2× that held. a caller who rode a rug down with you lands here, as a bad picker, not a dumper.`}
        />
        <Sin
          tag="FLOORS"
          weight="caps, never boosts"
          body={`selling into followers at ${TRUST_V5.soldFloor.d}× the usual rate caps the letter at D, at ${TRUST_V5.soldFloor.f}× at F. no 2× in ${TRUST_V5.wipeoutCalls}+ calls caps it at C. what followers got sets a ceiling of its own, not measured against other callers (the typical caller's follower is down about half a day later): a typical follower down more than 10% stops the letter at A, 25% at C, 50% at D. more than ${Math.round(TRUST_V5.rugFloor.above * 100)}% of calls rugged stops it at D. if we couldn't read the caller's own exit on over ${Math.round(TRUST_V5.exitUnknownMax * 100)}% of calls, it stops at ${TRUST_V5.exitsCappedGrade}. an S takes ${TRUST_V5.minCalls.S} settled calls and an A takes ${TRUST_V5.minCalls.A}: a short hot streak isn't a record.`}
        />
      </div>

      {/* The fairness rule — its own green block. */}
      <div className="mt-3 border-2 border-green-500/40 bg-green-500/10 px-4 py-4">
        <p className="silk text-[10px] tracking-[0.08em] text-green-400">THE FAIRNESS RULE</p>
        <p className="mt-2 serif text-[16px] leading-relaxed text-zinc-200">
          dying isn&apos;t the crime — almost everything here dies. a caller who{" "}
          <strong className="text-green-400">rode it down with you</strong> is graded as a bad picker,
          never as a dumper. a coin that ran and gave you a{" "}
          <strong className="text-green-400">real window to sell at a profit</strong> before it died
          doesn&apos;t count against the caller at all.
        </p>
      </div>

      <p className="mt-3 serif text-[13px] leading-relaxed text-zinc-500">
        every rate is pulled toward the usual rate in proportion to how thin the record is, so a
        five-call streak can&apos;t mint a star, and the band on the score widens while the sample is
        thin. a caller at every usual rate scores {TRUST_V5.normKarma}, a B. the typical settled return is
        on the card and is not part of the letter: the middle call in this corpus is down{" "}
        {pc(Math.abs(TRUST_PRIORS.typicalReturn.median))}.
      </p>

      {/* 5 · THE GRADE SCALE — the bam payoff. */}
      <p className="silk mt-8 text-[10px] tracking-[0.08em] text-zinc-500">THE GRADE SCALE</p>
      <div className="mt-3 overflow-hidden border-2 border-foreground">
        {SCALE.map(([g, t, c, tint, mean], i) => (
          <div
            key={g}
            className={`flex items-baseline gap-3 px-4 py-3 ${i > 0 ? "border-t-2 border-foreground" : ""} ${TINT_BG[tint]}`}
          >
            <span className={`silk w-6 shrink-0 text-lg font-bold ${c}`}>{g}</span>
            <span className={`serif w-32 shrink-0 text-lg font-bold ${c}`}>{t}</span>
            <span className="serif text-[15px] leading-snug text-zinc-400">{mean}</span>
          </div>
        ))}
      </div>

      {/* 6 · BEYOND CALLERS — the same idea applied to everyone else who touches a coin. */}
      <p className="silk mt-8 text-[10px] tracking-[0.08em] text-zinc-500">BEYOND CALLERS</p>
      <div className="mt-3 grid gap-3">
        <Sin tint="amber" tag="DEVS" weight="DEV KARMA · AGAINST THE DEV NORM, NOT THE CALLER ONE"
          body="a dev is graded on two things across every pump.fun launch: did they dump on the buyers (sold their bag in profit and the coin now sits 80%+ under its high), and did other wallets walk out of the creation block with 20%+ of supply. the average dev lands mid-C; an S takes a quarter of the norm's rates on both." />
        <Sin tint="amber" tag="TRADERS" weight="NO PUBLIC CALLS · THEIR BUYS ARE THE CALLS"
          body="a wallet with no callouts is graded on its own buys, priced the same way. on apps like Fomo every buy is pushed to followers who copy it, so a buy really is a call: those are tagged Fomo calls, read from Fomo's gas relayer on-chain. undoxxed wallets stay undoxxed." />
        <Sin tint="red" tag="MEMORY" weight="SEPARATE FROM THE GRADE · EVERY ROW LINKS TO THE CHAIN"
          body="every launch block, every caller's calls and every coin opened is written down per wallet. a crew is wallets that bought 3+ launches' creation blocks together and cashed out in seconds. a side wallet is named only past a hard bar: 10+ of one caller's calls over 2+ weeks, bots filtered, proven when there's a direct transfer between the two. a side wallet found by pattern alone is shown on the wallet page and doesn't move the grade; the grade counts linked wallets, the ones a transfer from the caller proves. a sleuth report is a named third party's allegation, shown with its source and date. it does not confirm a wallet and it does not move the grade." />
        <Sin tint="green" tag="COINS" weight="WHO HOLDS IT NOW BEATS WHO BOUGHT AT LAUNCH"
          body="past day one, the risk is who sits on the supply today. every top holder is checked against everything above, the book is summed into a share held by bad records, clean ones and unknowns, top holders' last-24h selling is read from the trades, and an hourly snapshot shows who's arriving and who's leaving." />
        <Sin tint="green" tag="DATA" weight="WHERE IT COMES FROM"
          body="the solana chain itself for trades, funders and holders. GeckoTerminal, DexScreener and GMGN for prices and candles. pump.fun for callouts and launches. GMGN also labels the wallets in a coin's holder list (bundler, insider, sniper, smart money, KOL, fresh wallet, whale, bot): Karma keeps every label it reads, per wallet and coin, so a wallet labelled a bundler on one coin is shown as one on the next." />
      </div>

      {/* Single closing line to /audit. */}
      <p className="mt-8 text-center">
        <Link href="/audit" className="silk text-[11px] tracking-[0.08em] text-green-400 underline">
          we grade ourselves too, and publish where we&apos;re wrong →
        </Link>
      </p>
    </main>
  );
}

const TINT_BG: Record<string, string> = {
  green: "bg-green-500/10",
  lime: "bg-lime-500/10",
  amber: "bg-amber-500/10",
  orange: "bg-orange-500/10",
  red: "bg-red-500/10",
};

const TINT_TEXT: Record<string, string> = {
  green: "text-green-400",
  red: "text-red-500",
  amber: "text-amber-400",
};

const TINT_BORDER: Record<string, string> = {
  green: "border-green-500/40",
  red: "border-red-500/40",
  amber: "border-amber-500/40",
};

function Step({ n, tint, head, body }: { n: string; tint: string; head: string; body: string }) {
  return (
    <div className={`border-2 ${TINT_BORDER[tint]} ${TINT_BG[tint]} px-4 py-4`}>
      <div className={`silk text-2xl font-bold ${TINT_TEXT[tint]}`}>{n}</div>
      <p className="silk mt-2 text-[11px] font-bold tracking-[0.06em] text-foreground">{head}</p>
      <p className="serif mt-2 text-[14px] leading-snug text-zinc-400">{body}</p>
    </div>
  );
}

function Stat({ tint, v, k }: { tint: string; v: string; k: string }) {
  return (
    <div className={`border-2 ${TINT_BORDER[tint]} ${TINT_BG[tint]} px-3 py-4 text-center`}>
      <div className={`text-3xl font-bold tnum ${TINT_TEXT[tint]}`}>{v}</div>
      <div className="mt-1.5 serif text-[12px] leading-tight text-zinc-500">{k}</div>
    </div>
  );
}

function Sin({ tag, weight, body, tint = "red" }: { tag: string; weight: string; body: string; tint?: string }) {
  return (
    <div className={`flex items-start gap-3 border-2 px-4 py-3 ${TINT_BORDER[tint]} ${TINT_BG[tint]}`}>
      <span className={`silk mt-0.5 shrink-0 rounded px-2 py-1 text-[11px] font-bold tracking-[0.08em] ${TINT_TEXT[tint]}`}>
        {tag}
      </span>
      <div>
        <p className="serif text-[15px] leading-relaxed text-zinc-200">{body}</p>
        <p className={`silk mt-1 text-[9px] tracking-[0.08em] ${TINT_TEXT[tint]}`}>{weight}</p>
      </div>
    </div>
  );
}
