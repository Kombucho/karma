import Link from "next/link";

/**
 * One plain line under each section title on the coin page: what you're looking at and why it matters, with the
 * glossary entry for the word behind it. Keyed by the section title, so every box gets it without per-panel wiring.
 */
const LINES: Record<string, [string, string]> = {
  "WHO CALLED IT": ["Everyone who publicly told followers to buy this, newest first, with their grade. D and F callers have a record of selling into the people who follow them.", "caller"],
  "RANGE CLUSTERS": ["Wallet groups from Karma's own study of who kept buying the same coins while they ranged after a dump, and what share of those coins later ran again. A behavioural read. Not a grade, not a confirmed caller, and not a third party's report.", "second-leg"],
  "WHO BOUGHT IT": ["The latest people buying this coin, newest first, with what Karma knows about each: their grade, and whether they've dumped, bundled launches or front-run calls before. Bots are left out. Someone with a bad record buying now is usually there to sell to whoever buys next.", "receipt"],
  "THE LAUNCH": ["The coin's first moment: who bought in the same instant as the dev, and whether they sold within seconds. A clean launch has nobody else in it.", "creation-block"],
  "THE DEV'S RECORD": ["What the wallet that launched this coin did with the coins it launched before.", "dev"],
  "HOLDER RECORDS": ["Of the biggest holders, the ones Karma has graded before, and what their record says.", "receipt"],
  "HOLDERS WITH RECEIPTS": ["Of the biggest holders, the ones Karma has graded before, and what their record says.", "receipt"],
  "THE COIN, NOW": ["What the coin and its holders are doing right now, from the last day of trades.", "verdict"],
  "WHO HOLDS IT NOW": ["The biggest holders today: when they got in, at what price, and whether they're adding or selling.", "insider-shaped"],
  "INSIDERS STILL IN": ["Wallets that got in at launch (snipers, wallets born just to buy) and still hold. They can sell on you any time.", "insider-shaped"],
  "THE MOVES · WHO DROVE THEM": ["The sharp pumps and dumps, and the wallets behind each one.", "receipt"],
  "HOW IT AGED": ["The coin's market cap at fixed points since launch.", "verdict"],
  "THE CROWD": ["A sample of all holders, not just the top: how many look like real traders, and how many are fresh or farmed wallets.", "fresh-wallet"],
  "CONNECTED WALLETS": ["Top holders who all got their first SOL from the same wallet: many names, one owner.", "connected-wallets"],
  "DEPLOYER FARMS HOLDERS": ["The dev's wallet paid SOL to many new wallets: it built its own crowd.", "purse"],
  "IDENTICAL BUYS": ["Groups of wallets buying exactly the same amount, minutes apart: scripted buying, not people.", "manufactured-book"],
  "SYBIL BUNDLES": ["New wallets funded from one source, holding together: one buyer dressed up as many.", "bundle"],
  "HOW THEY TRADE IT": ["How the market behaves: fake volume, holders who only trade this coin's family, liquidity someone could pull.", "wash-volume"],
  "INSIDER-SHAPED SUPPLY": ["How much is held by snipers, wallets born to buy it, and bags moved in rather than bought.", "insider-shaped"],
  "SMART MONEY & FRESH WALLETS": ["Whether wallets with strong trading records are buying or leaving, and whether brand-new wallets are piling in.", "smart-money"],
};

export default function Explain({ title }: { title: string }) {
  const key = title.replace(/^⚑\s*/, "").trim().toUpperCase();
  const line = LINES[key];
  if (!line) return null;
  return (
    <p className="-mt-1 mb-2 text-[11px] leading-snug text-zinc-500">
      {line[0]}{" "}
      <Link href={`/glossary#${line[1]}`} className="underline decoration-dotted hover:text-zinc-300">
        what&apos;s this?
      </Link>
    </p>
  );
}
