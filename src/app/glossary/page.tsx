import type { Metadata } from "next";
import Link from "next/link";
import { TRUST_V5 as T } from "@/lib/karma/scoring.config";
import { GRADE_STYLE } from "@/lib/karma/grade-ui";

export const metadata: Metadata = {
  title: "Glossary — Karma",
  description: "Every word Karma uses, in plain language: receipts, callers, calls, sold into you, creation blocks, related wallets, fresh wallets, smart money and the rest.",
};

/**
 * Every term the site uses, in plain words, each with an anchor (/glossary#receipt) so any page can link a word to it.
 * Written for someone who has never read a block explorer: what the word means, then why it matters to you.
 */
const GROUPS: Array<{ title: string; terms: Array<{ id: string; term: string; means: string; matters?: string }> }> = [
  {
    title: "The basics",
    terms: [
      {
        id: "receipt",
        term: "Receipt",
        means: "The on-chain proof behind something Karma says: a transaction anyone can open on Solscan and check. Karma never asks you to trust it; every claim links to its receipt.",
        matters: "If a line on Karma has no receipt behind it, Karma doesn't say it.",
      },
      { id: "caller", term: "Caller", means: "Someone who publicly tells their followers to buy a coin, on pump.fun or X.", matters: "Karma grades callers on what happened to the people who listened." },
      { id: "call", term: "Call (callout)", means: "One public 'buy this' post about one coin, with the price at the moment it was posted." },
      { id: "settled", term: "Settled call", means: "A call old enough to judge: at least a day has passed, so Karma knows how it turned out for followers." },
      { id: "open-call", term: "Open call (pending)", means: "A call too recent to judge yet. It doesn't count toward a grade until it settles." },
      { id: "grade-pending", term: "Grade pending", means: "More than a quarter of a caller's settled calls couldn't be priced from a real day of candles yet, and the rest point to C or better. The calls that fail to price are mostly coins that died, so a letter from the rest would look better than the caller is. Karma waits for the next look instead. A D or F still shows: the missing calls could only make it worse." },
      { id: "dev", term: "Dev (deployer)", means: "The wallet that launched the coin." },
      { id: "verdict", term: "Verdict", means: "Karma's one-line read of a coin or wallet: NO RED FLAGS / CAREFUL / DANGER on the coin page header, and caution / coordinated / danger on the holder scan when something is on record.", matters: "A coin's verdict can change after launch: new callers arrive, wallets with bad records buy in. The page shows what changed and when." },
    ],
  },
  {
    title: "Grading callers",
    terms: [
      { id: "grade", term: "Grade (S to F)", means: "How following a caller has gone for the people who did. S and A: followers did better than usual. B: about typical. C: below typical. D and F: they tend to sell into their own followers.", matters: "It's not how much the caller made. A caller can get rich and still be an F." },
      { id: "sold-into-you", term: "Sold into you", means: "The caller bought before posting, then sold a big part of their bag within about 30 minutes of the call, at a profit. Your buy was their exit. A sale from one of their linked wallets counts the same." },
      { id: "rugged", term: "Rugged", means: "The coin collapsed to near zero within a day of the call. It counts against the caller even if it pumped first." },
      { id: "hit-2x", term: "Hit 2×", means: "The coin at least doubled from the call price and didn't rug afterwards. A 2× that then collapsed doesn't count." },
      { id: "lost", term: "Lost / held", means: "Lost: followers were down a day later. Held: it went nowhere much." },
      { id: "karma-score", term: "Karma score (0 to 100)", means: "The number behind the grade, with a range showing how sure Karma is. Few settled calls mean a wide range." },
    ],
  },
  {
    title: "Reading a coin",
    terms: [
      { id: "creation-block", term: "Creation block (block 0)", means: "The very first moment a coin exists. Wallets that buy in that same instant almost always knew it was coming.", matters: "Big buys in the creation block, sold within seconds, are the classic insider launch." },
      { id: "sniper", term: "Sniper", means: "A wallet (usually a bot) that buys in the first seconds or minutes of a launch." },
      { id: "bundle", term: "Bundle", means: "A defined pattern: several wallets funded by the same source, buying together. Karma does not use the word as a label on a wallet. On the coin page the same fact is 'shared funders' or 'related wallets'." },
      { id: "fresh-wallet", term: "Fresh wallet", means: "A wallet born days or hours before it bought. Real traders have history; throwaway wallets don't." },
      { id: "insider-shaped", term: "Insider-shaped supply", means: "The share of a coin held by snipers, wallets born just to buy it, and bags moved in from other wallets rather than bought." },
      {
        id: "second-leg",
        term: "Second leg (range clusters)",
        means: "On a coin that pumped, dumped, and then went sideways, a second leg is a later high at least twice the low of that range. Karma's range clusters are wallet groups that kept buying the same coins during that sideways stretch, with the share of those coins that later made a second leg set next to the 56.5% base rate.",
        matters: "It is Karma's own behavioural read, from a static study dated 21 Nov 2026. It is not an allegation, not a confirmed caller wallet, and not a third-party sleuth report. It is not a score. Among 2,372 recurring wallets, none beat the base rate after the study corrected for testing that many wallets.",
      },
      { id: "connected-wallets", term: "Connected wallets (one actor)", means: "Top holders who all got their first SOL from the same wallet. Many names, one owner." },
      { id: "manufactured-book", term: "Identical buys", means: "Top holders holding near-identical amounts. Crowds usually buy in many sizes; the same size again and again is the pattern this line describes." },
      { id: "wash-volume", term: "Wash volume (turnover)", means: "Trading volume far bigger than the pool could honestly carry: often the same wallets trading back and forth to look busy." },
      { id: "smart-money", term: "Smart money", means: "GMGN's label for wallets with a strong trading record. Karma shows it as 'GMGN labels as smart money', and whether those wallets are buying the coin or leaving it." },
      { id: "wallet-labels", term: "Wallet labels", means: "Tags from GMGN's holder list, shown with GMGN's name: insider, sniper, smart money, KOL, fresh wallet, whale, bot, and wallets GMGN labels as bundlers. 'GMGN labels as bundler on 3 coins' means GMGN used that tag in three coins' holder lists.", matters: "Karma quotes the tag. It does not treat the tag as its own finding. The tag GMGN labels as bundler, and its insider tag, count against a wallet the first time; sniper once it's seen on 2+ coins." },
      { id: "bundler", term: "Bundler", means: "GMGN's word for a wallet it says bought with other wallets for one owner, usually at launch. Karma only shows it as 'GMGN labels as bundler'." },
      { id: "insider", term: "Insider", means: "A wallet that got into a coin before the public could, or was fed supply by the people behind it." },
      { id: "whale", term: "Whale", means: "A wallet big enough that its own buying or selling moves the price." },
      { id: "kol", term: "KOL", means: "Key opinion leader: an influencer whose wallet is publicly known." },
      { id: "liquidity", term: "Liquidity (pullable)", means: "The money in the pool that lets you sell. If one wallet can pull it, it can leave you unable to sell at all." },
      { id: "serial-launcher", term: "Serial launcher", means: "A dev who has launched many coins and none of them made it. Launching is their business, not this coin." },
    ],
  },
  {
    title: "Patterns across coins",
    terms: [
      { id: "crew", term: "Related wallets", means: "Wallets seen together on other coins, or that bought creation blocks together. Karma says 'related wallets' on the coin page. The older word 'crew' is not used there." },
      { id: "bot-network", term: "Bot network", means: "Wallets that buy launches for many unrelated devs: usually a sniping service or a paid group of wallets." },
      { id: "purse", term: "Purse (funder)", means: "The wallet that paid a new wallet its first SOL. One purse behind many 'buyers' is the tell of a fake crowd." },
      { id: "side-wallet", term: "Side wallet", means: "A second wallet a caller uses, proven when they fund it or move money to and from it." },
      { id: "linked-wallet", term: "Linked wallet", means: "A wallet the caller sent SOL to (0.1 SOL or more, read from the caller's own transfers), or gave its first SOL.", matters: "If a linked wallet buys before a call and sells into the people who bought it, the grade counts that as the caller selling into you. Each one links to the transfer that proves it." },
      { id: "front-runner", term: "Front-runner", means: "A wallet that keeps buying in the minutes before a particular caller posts, then sells after: it knows what's coming." },
      { id: "twin-wallets", term: "Twin wallets", means: "Two wallets that buy the same coin in the same second, in the same proportion every time (often equal sizes), and sell in the same second, across many different callers' coins. One person or one bot running two wallets.", matters: "Karma counts a twin pair as one buyer when it says how many wallets bought, so a crowd isn't made to look bigger. It's not a warning about the coin: coins with twins in them didn't end any differently once bot-heavy coins were compared like for like." },
      { id: "copy-bot", term: "Copy bot", means: "A wallet that buys within seconds of a caller's own buy, call after call: it's copying their trades automatically." },
      { id: "pattern-proven", term: "Pattern vs proven", means: "Pattern: it keeps happening, far more than chance. Proven: a transaction shows the tie." },
      {
        id: "sleuth-report",
        term: "Sleuth report",
        means: "A named third party's public report about a caller and wallets, shown with the source, the date, a confidence label, and whether each address was checked to exist. Karma phrases it as what that source alleges. Dollar amounts are that source's figures.",
        matters: "It is not Karma's finding of a crime. A wallet is confirmed only with proof from the account itself. A sleuth-attributed wallet is not merged into confirmed wallets and is not scored as if it were. A prefix with no full address is a note, not a wallet.",
      },
    ],
  },
  {
    title: "Using Karma",
    terms: [
      { id: "fresh-scan", term: "Fresh scan", means: "Karma reading a coin live off the chain right now: every holder, who funded them, how they entered. It costs real server time." },
      { id: "stored-read", term: "Stored scan", means: "A scan Karma already ran recently (under 30 minutes old), shown again without re-reading the chain." },
      { id: "fresh-scans", term: "Fresh scans", means: "A new read of a coin, live off the chain. Karma is free: everyone gets 10 fresh scans a day, and coins it has already read stay open with no limit." },
    ],
  },
];

export default function GlossaryPage() {
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-10">
      <p className="silk text-[10px] tracking-[0.08em]">▶ GLOSSARY</p>
      <h1 className="serif mt-2 text-[clamp(22px,3.6vw,32px)] font-bold leading-tight">Every word Karma uses, in plain language</h1>
      <p className="mt-3 text-sm leading-relaxed text-zinc-400">
        Karma reads the chain and says what it found. Some of the words are trader shorthand; here is what each one means, and why it matters to you.
        How the grade is computed is on <Link href="/methodology" className="underline">how it grades</Link>.
      </p>
      <nav className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-500">
        {GROUPS.flatMap((g) => g.terms).map((t) => (
          <a key={t.id} href={`#${t.id}`} className="underline decoration-dotted hover:text-zinc-300">{t.term}</a>
        ))}
      </nav>
      <GradeMath />
      {GROUPS.map((g) => (
        <section key={g.title} className="mt-8">
          <p className="silk text-[10px] tracking-[0.08em] text-zinc-500">{g.title.toUpperCase()}</p>
          <dl className="mt-2 divide-y divide-white/10 border-y border-white/10">
            {g.terms.map((t) => (
              <div key={t.id} id={t.id} className="scroll-mt-6 py-3">
                <dt className="font-semibold text-zinc-100">{t.term}</dt>
                <dd className="mt-1 text-sm leading-relaxed text-zinc-400">{t.means}</dd>
                {t.matters ? <dd className="mt-1 text-sm leading-relaxed text-zinc-300">Why it matters: {t.matters}</dd> : null}
              </div>
            ))}
          </dl>
        </section>
      ))}
    </main>
  );
}

const pc = (x: number) => `${Math.round(x * 100)}%`;
const LETTERS = [
  ["S", "Chad", `rarely sells into followers and followers did clearly better than usual (needs ${T.minCalls.S}+ settled calls)`],
  ["A", "Solid", `followers did better than usual (needs ${T.minCalls.A}+ settled calls)`],
  ["B", "Fair", "about as good as a typical caller for the people who follow"],
  ["C", "Coinflip", "worse than typical for followers"],
  ["D", "Exit Liquidity", "sells into followers more than most callers"],
  ["F", "Larper", "sells into followers about twice as often as most, or worse"],
] as const;

/**
 * The grade, explained the way you'd explain it to a friend: three counts, a fairness step, one formula, cut-offs and
 * floors, then a worked example. Every number is read from TRUST_V5, so the page can't drift from the model; the
 * worked example was run through the engine itself (20 Oct 2026: karma 45.2 → C).
 */
function GradeMath() {
  return (
    <section id="grade-math" className="mt-8 scroll-mt-6 border-2 border-foreground px-4 py-4">
      <p className="silk text-[10px] tracking-[0.08em] text-zinc-500">HOW A GRADE IS WORKED OUT</p>
      <h2 className="mt-1 text-lg font-bold">S to F, from three counts</h2>
      <ol className="mt-3 list-decimal space-y-3 pl-5 text-sm leading-relaxed text-zinc-300">
        <li>
          <span className="font-semibold text-zinc-100">Count three things across the caller&apos;s settled calls.</span> How often they{" "}
          <a href="#sold-into-you" className="underline decoration-dotted">sold into you</a> (bought before the post, sold half within 30 minutes at a profit). How
          often following them cost money (down a day later, collapsed, or the coin went nowhere). How often the coin gave a real 2× chance.
        </li>
        <li>
          <span className="font-semibold text-zinc-100">Compare with a typical caller.</span> Across {T.corpus.wallets} callers and{" "}
          {T.corpus.calls.toLocaleString()} calls, a typical caller sells into followers on {pc(T.sold.p)} of calls, costs followers money on {pc(T.bad.p)}, and
          gives a 2× chance on {pc(T.win.p)}.
        </li>
        <li>
          <span className="font-semibold text-zinc-100">Be fair to thin records.</span> With few calls, luck dominates, so each rate is pulled toward the typical
          rate, less and less as calls pile up. Five lucky calls can&apos;t make an S; five unlucky ones can&apos;t make an F. That&apos;s why every grade shows a
          range: fewer calls, wider range.
        </li>
        <li>
          <span className="font-semibold text-zinc-100">One number, 0 to 100, where a typical caller scores {T.normKarma}.</span> Selling into followers weighs most
          (it&apos;s squared): every point of it costs a lot. Then the money: losing less often than typical lifts the score, getting 2× chances lifts it a little.
          The money part can move the score at most ×{T.weights.moneyMin} to ×{T.weights.moneyMax}.
          <span className="mt-1 block font-mono text-[11px] text-zinc-500">
            score = {T.normKarma} × ((1 − sold) ÷ (1 − {T.sold.p}))² × money · money = (typical loss rate ÷ their loss rate)² × √(their 2× rate ÷ typical 2× rate)
          </span>
        </li>
        <li>
          <span className="font-semibold text-zinc-100">Letters from the score:</span> S {T.grades.S}+, A {T.grades.A}+, B {T.grades.B}+, C {T.grades.C}+, D {T.grades.D}+,
          F below. Top letters must also earn it on money: an A needs followers doing better than typical, an S also needs rare selling into followers.
        </li>
        <li>
          <span className="font-semibold text-zinc-100">Floors no score can beat.</span> Selling into followers {T.soldFloor.d}× as often as a typical caller caps
          the grade at D, {T.soldFloor.f}× at F. No 2× chance in {T.wipeoutCalls}+ settled calls caps it at C. What followers got caps it too, as fixed bars: a typical follower down more than 10% a day later stops the letter at A, 25% at C, 50% at D. Over {Math.round(T.rugFloor.above * 100)}% of calls rugged stops it at D. The caller&apos;s own exit unread on over {Math.round(T.exitUnknownMax * 100)}% of calls stops it at {T.exitsCappedGrade}.
        </li>
      </ol>

      <p className="silk mt-4 text-[10px] tracking-[0.08em] text-zinc-500">WORKED EXAMPLE</p>
      <p className="mt-1 text-sm leading-relaxed text-zinc-300">
        A caller with 20 settled calls: sold into followers on 6, cost followers money on 14, gave a 2× chance on 6.
      </p>
      <ul className="mt-1 space-y-0.5 text-sm text-zinc-400">
        <li>· sold into followers: 6 of 20 is 30%; pulled toward typical, 26.5%</li>
        <li>· cost money: 70%, pulled to 71.8% (a bit better than typical 73.6%); 2× chances: 30%, pulled to 26.6%</li>
        <li>· money factor: (73.6 ÷ 71.8)² × √(26.6 ÷ 25.1) = ×1.08</li>
        <li>· score: 50 × (73.5% ÷ 80.4%)² × 1.08 = <span className="font-semibold text-zinc-100">45</span>, between C ({T.grades.C}) and B ({T.grades.B}): a C</li>
      </ul>
      <p className="mt-2 text-sm leading-relaxed text-zinc-400">
        For scale: a perfectly typical caller scores 50 (B). An honest one with good picks (sold into followers once, 9 chances to double) scores 94 (S). One
        who sold into followers on half their calls scores 27, and the floor makes it an F.
      </p>

      <p className="silk mt-4 text-[10px] tracking-[0.08em] text-zinc-500">THE LETTERS</p>
      <ul className="mt-1 space-y-1 text-sm">
        {LETTERS.map(([g, title, words]) => (
          <li key={g} className="flex gap-2">
            <span className={`silk w-5 shrink-0 font-bold ${GRADE_STYLE[g].text}`}>{g}</span>
            <span className="text-zinc-300"><span className="font-semibold text-zinc-100">{title}</span>: {words}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[11px] text-zinc-500">
        Why these weights: they were measured, not chosen. The full method, and how it was tested on calls the model never saw, is on{" "}
        <Link href="/methodology" className="underline">how it grades</Link>.
      </p>
    </section>
  );
}

