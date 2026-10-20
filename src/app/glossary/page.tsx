import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Glossary — Karma",
  description: "Every word Karma uses, in plain language: receipts, callers, calls, sold into you, creation blocks, crews, fresh wallets, smart money and the rest.",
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
      { id: "dev", term: "Dev (deployer)", means: "The wallet that launched the coin." },
      { id: "verdict", term: "Verdict", means: "Karma's one-line read of a coin or wallet: SAFE / CAREFUL / DANGER on the coin page header, clean / caution / coordinated / danger on the holder scan.", matters: "A coin's verdict can change after launch: new callers arrive, wallets with bad records buy in. The page shows what changed and when." },
    ],
  },
  {
    title: "Grading callers",
    terms: [
      { id: "grade", term: "Grade (S to F)", means: "How following a caller has gone for the people who did. S and A: followers did better than usual. B: about typical. C: below typical. D and F: they tend to sell into their own followers.", matters: "It's not how much the caller made. A caller can get rich and still be an F." },
      { id: "sold-into-you", term: "Sold into you", means: "The caller bought before posting, then sold a big part of their bag within about 30 minutes of the call, at a profit. Your buy was their exit." },
      { id: "rugged", term: "Rugged", means: "The coin collapsed to near zero after the call, with no real chance to get out." },
      { id: "hit-2x", term: "Hit 2×", means: "The coin at least doubled from the call price, giving followers a real chance to take profit." },
      { id: "lost", term: "Lost / held", means: "Lost: followers were down a day later. Held: it went nowhere much." },
      { id: "karma-score", term: "Karma score (0 to 100)", means: "The number behind the grade, with a range showing how sure Karma is. Few settled calls mean a wide range." },
    ],
  },
  {
    title: "Reading a coin",
    terms: [
      { id: "creation-block", term: "Creation block (block 0)", means: "The very first moment a coin exists. Wallets that buy in that same instant almost always knew it was coming.", matters: "Big buys in the creation block, sold within seconds, are the classic insider launch." },
      { id: "sniper", term: "Sniper", means: "A wallet (usually a bot) that buys in the first seconds or minutes of a launch." },
      { id: "bundle", term: "Bundle", means: "Several wallets funded by the same source, buying together. They look like many people; they're one." },
      { id: "fresh-wallet", term: "Fresh wallet", means: "A wallet born days or hours before it bought. Real traders have history; throwaway wallets don't." },
      { id: "insider-shaped", term: "Insider-shaped supply", means: "The share of a coin held by snipers, wallets born just to buy it, and bags moved in from other wallets rather than bought." },
      { id: "connected-wallets", term: "Connected wallets (one actor)", means: "Top holders who all got their first SOL from the same wallet. Many names, one owner." },
      { id: "manufactured-book", term: "Manufactured book", means: "Top holders holding near-identical amounts. Real crowds buy in all sizes; scripts buy the same size again and again." },
      { id: "wash-volume", term: "Wash volume (turnover)", means: "Trading volume far bigger than the pool could honestly carry: often the same wallets trading back and forth to look busy." },
      { id: "smart-money", term: "Smart money", means: "Wallets with a strong trading record (GMGN's smart-money tag). Karma shows whether they're buying the coin or leaving it." },
      { id: "kol", term: "KOL", means: "Key opinion leader: an influencer whose wallet is publicly known." },
      { id: "liquidity", term: "Liquidity (pullable)", means: "The money in the pool that lets you sell. If one wallet can pull it, it can leave you unable to sell at all." },
      { id: "serial-launcher", term: "Serial launcher", means: "A dev who has launched many coins and none of them made it. Launching is their business, not this coin." },
    ],
  },
  {
    title: "Patterns across coins",
    terms: [
      { id: "crew", term: "Crew", means: "A set of wallets that bought the creation block of at least 3 launches together and sold within seconds on most of them. Seen on /proof." },
      { id: "bot-network", term: "Bot network", means: "A crew that buys launches for many unrelated devs: usually a sniping service or a paid bundler." },
      { id: "purse", term: "Purse (funder)", means: "The wallet that paid a new wallet its first SOL. One purse behind many 'buyers' is the tell of a fake crowd." },
      { id: "side-wallet", term: "Side wallet", means: "A second wallet a caller uses, proven when they fund it or move money to and from it." },
      { id: "front-runner", term: "Front-runner", means: "A wallet that keeps buying in the minutes before a particular caller posts, then sells after: it knows what's coming." },
      { id: "copy-bot", term: "Copy bot", means: "A wallet that buys within seconds of a caller's own buy, call after call: it's copying their trades automatically." },
      { id: "pattern-proven", term: "Pattern vs proven", means: "Pattern: it keeps happening, far more than chance. Proven: a transaction shows the tie." },
    ],
  },
  {
    title: "Using Karma",
    terms: [
      { id: "fresh-scan", term: "Fresh scan", means: "Karma reading a coin live off the chain right now: every holder, who funded them, how they entered. It costs real server time." },
      { id: "stored-read", term: "Stored scan", means: "A scan Karma already ran recently (under 30 minutes old), shown again without re-reading the chain." },
      { id: "credits", term: "Credits", means: "Paid reads, $0.05 each, bought with $KARMA on /credits. Everyone gets 2 free coin reads a day; $KARMA holders ($5+) read every stored scan free." },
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
