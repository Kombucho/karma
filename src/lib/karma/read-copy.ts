/**
 * Sentences a coin page, its API lines, and its card actually show.
 * The counts stay. Karma's own voice does not accuse, and it does not call a coin clean or safe.
 * A third-party tag may appear only as an attributed quote ("GMGN labels as bundlers").
 */

export interface LaunchOverlap {
  mint: string;
  shared: string[];
}

const shortMint = (mint: string) => `${mint.slice(0, 4)}…`;
const shortAddr = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

/**
 * Block-0 buyers who also bought other launches together.
 * The first overlap is the launch with the most shared wallets. Every later overlap is a launch
 * where at least two of them bought together — not the same wallet count on every launch.
 */
export function overlapCopy(overlaps: LaunchOverlap[], voice: "verdict" | "launch"): string | null {
  if (!overlaps.length) return null;
  const top = overlaps[0];
  const others = overlaps.length - 1;
  const where = shortMint(top.mint);
  const rest =
    others > 0
      ? `, and 2 or more of them bought ${others} other launch${others === 1 ? "" : "es"} together`
      : "";
  if (voice === "verdict") {
    return `the wallets that bought at launch have bought other launches together before: ${top.shared.length} of them bought ${where} in the same block${rest}`;
  }
  return `${top.shared.length} of these block-0 buyers also bought ${where} together in its creation block${rest}.`;
}

export function repeatBuyerCopy(n: number): string {
  const buyer = n === 1 ? "buyer has" : "buyers have";
  return `${n} block-0 ${buyer} bought other launches' creation blocks too. Karma has not seen these same wallets together on another launch.`;
}

export function jitoTipCopy(n: number): string {
  if (n === 1) return "1 creation-block buyer paid a Jito tip to land its buy in the same block.";
  return `${n} creation-block buyers paid a Jito tip to land their buys in the same block.`;
}

/** At most four decimals under 1, two from 1 to 100, none above that. Never the old six-decimal dump. */
export function roundTokenAmount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0";
  const digits = n >= 100 ? 0 : n >= 1 ? 2 : 4;
  return n.toFixed(digits).replace(/\.?0+$/, "");
}

export function quoteTransferCopy(
  transfers: Array<{ to: string; mint: string; amount: number }>,
  symbol: string | null,
): { line: string; detail: string } {
  const n = transfers.length;
  const oneMint = transfers.every((t) => t.mint === transfers[0]?.mint);
  const ticker = symbol ? `$${symbol.replace(/^\$/, "")}` : null;
  const name = ticker ?? (oneMint ? `tokens (${shortAddr(transfers[0].mint)})` : "tokens");
  const wallets = n === 1 ? "wallet" : "wallets";
  const line = `The launch transaction itself sent ${name} to ${n} ${wallets}, and all ${n} bought in the same block.`;
  const bits = transfers.map((t) => {
    const token = ticker && oneMint ? ticker : shortAddr(t.mint);
    return `${roundTokenAmount(t.amount)} of ${token} to ${shortAddr(t.to)}`;
  });
  return { line, detail: `Transfer amounts, rounded: ${bits.join(", ")}.` };
}

export const TOKEN_SAFETY_PASS =
  "token safety: mint and freeze authority revoked · no sell-blocking token extensions";

export const TOKEN_SAFETY_NOTE =
  "The token contract itself is standard; the risk above is about who bought and holds it.";

export interface TokenSafetyLike {
  program?: string;
  severity?: string;
  risks?: string[];
  checked?: boolean;
  unchecked_reason?: string | null;
}

/** A failed or unsupported read is not a pass. Old scans stored that failure as program "other" and severity "clean". */
export function tokenSafetyCopy(ts: TokenSafetyLike | null | undefined): {
  state: "pass" | "risk" | "unchecked";
  line: string;
  reason: string | null;
} {
  if (!ts) return { state: "unchecked", line: "token safety: not checked", reason: "the check did not run" };
  const risks = ts.risks ?? [];
  const legacyMiss =
    ts.checked == null && ts.program === "other" && (ts.severity === "clean" || !ts.severity) && risks.length === 0;
  if (ts.checked === false || ts.severity === "unknown" || legacyMiss) {
    return {
      state: "unchecked",
      line: "token safety: not checked",
      reason:
        ts.unchecked_reason ||
        (ts.program === "other"
          ? "this mint could not be read as an SPL or Token-2022 token"
          : "the token account could not be read"),
    };
  }
  if (ts.severity === "danger" || ts.severity === "caution" || risks.length > 0) {
    return {
      state: "risk",
      line: `token safety: ${risks.length ? risks.join(" · ") : "a token setting needs a look"}`,
      reason: null,
    };
  }
  if (ts.severity === "clean") return { state: "pass", line: TOKEN_SAFETY_PASS, reason: null };
  return {
    state: "unchecked",
    line: "token safety: not checked",
    reason: ts.unchecked_reason || "the token account could not be read",
  };
}

export function buyerRecordCopy(bad: number, of: number): string {
  const what = "selling into buyers, buying ahead of calls, or a D/F grade";
  if (bad === 1) return `1 of the ${of} latest buyers has a bad record (${what})`;
  return `${bad} of the ${of} latest buyers have a bad record (${what})`;
}

export function devLaunchShareCopy(n: number, checked: number): string {
  return `other wallets held 20%+ out of the creation block on ${n} of ${checked} checked`;
}

export function quietLaunchCopy(): string {
  return "nobody but the dev bought in the creation block";
}

export interface GmgnTagCounts {
  kol?: number;
  sniper?: number;
  bundler?: number;
  rat_trader?: number;
}

export function gmgnLabelsLine(counts: GmgnTagCounts, botRate: number | null): string | null {
  const parts: string[] = [];
  if (counts.kol) parts.push(`${counts.kol} KOL${counts.kol === 1 ? "" : "s"}`);
  if (counts.sniper) parts.push(`${counts.sniper} sniper${counts.sniper === 1 ? "" : "s"}`);
  if (counts.bundler) parts.push(`${counts.bundler.toLocaleString()} wallet${counts.bundler === 1 ? "" : "s"} GMGN labels as bundler${counts.bundler === 1 ? "" : "s"}`);
  if (counts.rat_trader) parts.push(`${counts.rat_trader} insider${counts.rat_trader === 1 ? "" : "s"}`);
  if (botRate != null && botRate >= 0.1) parts.push(`${Math.round(botRate * 100)}% of traders GMGN labels as bots`);
  if (!parts.length) return null;
  return `GMGN labels: ${parts.join(" · ")}`;
}

/** Fresh-wallet share is a count, not a quality call. The second-leg study did not separate outcomes on it. */
export function freshWalletsCopy(wallets: number, pct: number, onlyBuying: number): string {
  const hold = `${wallets} new wallet${wallets === 1 ? "" : "s"} in the top 100 hold ${pct.toFixed(1)}%`;
  if (onlyBuying === wallets) return `${hold} and have only bought so far`;
  const bought = onlyBuying === 1 ? "1 of them has only bought so far" : `${onlyBuying} of them have only bought so far`;
  return `${hold}. ${bought}`;
}

export function relatedWalletsLabel(id: string | number, wallets: number, coins: number): string {
  return `Related wallets #${id}: ${wallets} wallets together on ${coins} coins`;
}

export function relatedWalletLink(id: string | number): string {
  return `related wallets #${id}`;
}

export function gmgnLabelTag(label: string, coins: number): string {
  return coins > 1 ? `GMGN labels as ${label} on ${coins} coins` : `GMGN labels as ${label}`;
}

export function sharedFunderRead(n: number, pct: number, funders: number, scripted: boolean): string {
  const who = funders === 1 ? "one shared funder" : `${funders} shared funders`;
  const how = scripted ? ", seeded in near-identical amounts" : "";
  return `${n} fresh holders on ${pct.toFixed(1)}% of supply trace to ${who}${how}`;
}

export function deployerSeededRead(count: string, txs: number, capped: boolean, sol: number): string {
  return `the deployer wallet has seeded ${count} wallets (${txs}${capped ? "+" : ""} txns, ${sol} SOL out)`;
}

export function crowdSampleRead(
  sampled: number,
  population: number,
  escalated: boolean,
  pct: number,
  band: number,
  withRecord: number,
  thin: number,
  shared: number,
): string {
  const sharedTxt = shared ? `, ${shared} shared purse${shared > 1 ? "s" : ""}` : "";
  return `sampled ${sampled} of ${population} holders${escalated ? ", widened" : ""}: ~${pct}% have no history ±${band}% (${withRecord} with a record, ${thin} fresh or farmed${sharedTxt})`;
}

export function crowdReadout(pct: number, band: number, sampled: number, population: number, shared: number): string {
  const mostly = pct >= 55 ? "fresh and farmed wallets, not buyers with a record" : "traders with their own history";
  const purse = shared ? `, and ${shared} of them share a funding purse` : "";
  return `About ${pct}% of the sampled holders have no history (±${band}, from ${sampled} of ${population} holders): mostly ${mostly}${purse}.`;
}

export function coordinationLead(how: string): string {
  return `Coordinated: ${how}.`;
}

export function noCoordinationLead(topN: number): string {
  return `No shared-funder group or graded dumper in the top ${topN}.`;
}

export function closingRead(kind: "heavy" | "thin" | "quiet"): string {
  if (kind === "heavy") return "Those wallets can sell into whoever buys next.";
  if (kind === "thin") return "Receipts are thin here: treat a missing record as missing, not as a pass.";
  return "Nothing here is a strong warning, and a missing record is not a pass.";
}

export function verdictLead(level: string, danger: number, careful: number): string | null {
  if (level === "danger") {
    return danger + careful > 1
      ? `Real risks here: ${danger + careful} things on record say be careful with this coin.`
      : "Real risk here: read the reason below before you buy.";
  }
  if (level === "careful") return "Mostly fine, but one thing on record is worth watching.";
  if (level === "ok") return "Nothing on record against it so far. Karma only reports what it can see on the chain, and that picture can be incomplete.";
  return null;
}

/** Plain lines under coin-page section titles. Keyed by the title with the flag mark stripped. */
export const COIN_SECTION_BLURBS: Record<string, [string, string]> = {
  "WHO CALLED IT": ["Everyone who publicly told followers to buy this, newest first, with their grade. D and F callers have a record of selling into the people who follow them.", "caller"],
  "RANGE CLUSTERS": ["Wallet groups from Karma's own study of who kept buying the same coins while they ranged after a dump, and what share of those coins later ran again. A behavioural read. Not a grade, not a confirmed caller, and not a third party's report.", "second-leg"],
  "WHO BOUGHT IT": ["The latest people buying this coin, newest first, with what Karma knows about each: their grade, and whether they've sold on followers, bought launches together with other wallets, or bought ahead of calls before. Bots are left out. Someone with a bad record buying now is usually there to sell to whoever buys next.", "receipt"],
  "THE LAUNCH": ["The coin's first moment: who bought in the same instant as the dev, and whether they sold within seconds. When nobody but the dev bought in the creation block, the line says so.", "creation-block"],
  "THE DEV'S RECORD": ["What the wallet that launched this coin did with the coins it launched before.", "dev"],
  "HOLDER RECORDS": ["Of the biggest holders, the ones Karma has graded before, and what their record says.", "receipt"],
  "HOLDERS WITH RECEIPTS": ["Of the biggest holders, the ones Karma has graded before, and what their record says.", "receipt"],
  "THE COIN, NOW": ["What the coin and its holders are doing right now, from the last day of trades.", "verdict"],
  "WHO HOLDS IT NOW": ["The biggest holders today: when they got in, at what price, and whether they're adding or selling.", "insider-shaped"],
  "INSIDERS STILL IN": ["Wallets that got in at launch (wallets that bought in the first minutes, wallets born just to buy) and still hold. They can sell on you any time.", "insider-shaped"],
  "THE MOVES · WHO DROVE THEM": ["The sharp pumps and dumps, and the wallets behind each one.", "receipt"],
  "HOW IT AGED": ["The coin's market cap at fixed points since launch.", "verdict"],
  "THE CROWD": ["A sample of all holders, not just the top: how many look like traders with a record, and how many are fresh or farmed wallets.", "fresh-wallet"],
  "CONNECTED WALLETS": ["Top holders who all got their first SOL from the same wallet: many names, one owner.", "connected-wallets"],
  "DEPLOYER SEEDED WALLETS": ["The dev's wallet paid SOL to many new wallets.", "purse"],
  "IDENTICAL BUYS": ["Groups of wallets buying exactly the same amount, minutes apart: the same size again and again.", "manufactured-book"],
  "SHARED FUNDERS": ["New wallets funded from one source, holding together: one buyer using many wallets.", "bundle"],
  "HOW THEY TRADE IT": ["How the market behaves: volume that a pool cannot carry, holders who only trade this coin's family, liquidity someone could pull.", "wash-volume"],
  "INSIDER-SHAPED SUPPLY": ["How much is held by wallets that bought in the first minutes, wallets born to buy it, and bags moved in rather than bought.", "insider-shaped"],
  "SMART MONEY & FRESH WALLETS": ["GMGN's labels for wallets it calls smart money, and its count of new wallets in the top 100. Karma names GMGN on each label. A new-wallet count is not a verdict.", "smart-money"],
};

export const DEV_HISTORY_READING = "Reading stored scans for the last 10 launches…";
export const DEV_HISTORY_UNAVAILABLE = "Launch-share history is unavailable right now. A blank is not a zero — the scan did not finish.";
export const DEV_HISTORY_NO_LIST = "Pump.fun didn't return a launch list, so there is no launch-share history to show.";

/** Past the settle budget the read is still going. The verdict word has already settled. */
export function deeperScanLine(names: string[]): string {
  return `deeper scan going on: ${names.join(", ")}`;
}

/** The hard cap passed and the read will not be retried on this view. */
export const READ_GAVE_UP = "the read didn't come back";

export function couldntReadLine(name: string, reason: string): string {
  const why = reason.replace(/\.+$/, "").trim() || READ_GAVE_UP;
  return `couldn't read: ${name} · ${why}`;
}

/** A section the share image never received. Not a failure of a read that ran. */
export function notReadLine(name: string, why?: string): string {
  const extra = why?.replace(/\.+$/, "").trim();
  return extra ? `not read: ${name} · ${extra}` : `not read: ${name}`;
}

export const LAUNCH_ELSEWHERE = "Karma reads pump.fun and LaunchLab launches; this coin launched elsewhere";
export const LAUNCH_TOO_FAR = "launch is too far back to read cheaply";
export const LAUNCH_UNREADABLE = "the creation block could not be read";
export const HOLDERS_NOT_SCANNED = "holders not scanned yet";
export const HOLDERS_SCANNING = "holders not scanned yet · scanning…";
export const INSIDERS_NONE = "No insider group is in the top holders.";

export function holdersScanFailed(reason: string): string {
  const why = reason.replace(/\.+$/, "").trim() || "the holder read didn't finish";
  return `couldn't scan holders: ${why}`;
}
