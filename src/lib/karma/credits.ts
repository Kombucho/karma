import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { fetchJson } from "./http";
import { serverCache, serverRpc } from "./registry";
import { gmgnKline } from "./sources/gmgn";
import { pumpFrontFetch } from "./sources/pump-http";
import { pumpFunCandles, pumpFunCoin } from "./sources/pumpfun";

/**
 * Scan credits, paid in $KARMA. A wallet sends $KARMA to the treasury; Karma reads the transfer off the chain and
 * credits the sender at CREDIT_USD a fresh scan, at the lower of its price when sent and when claimed. Each transfer is claimed once. Credits pay
 * for fresh scans past the free daily allowance, on the site (signed-in wallet) and on the API (key).
 *
 * Rows live in wallet_facts: `credits:<wallet>` (balance), `paid:<signature>` (a claimed transfer, never reused),
 * `apikey:<sha256 of the key>` (the wallet a key spends from). No expiry. Balances only change through the Postgres
 * functions in db/schema.sql (add_credits, spend_credit, refund_credit, claim_payment), so racing requests can't lose one.
 */

export const CREDIT_USD = Number(process.env.KARMA_CREDIT_USD ?? 0.05);
export const TREASURY = process.env.KARMA_TREASURY ?? "";
const MINT = process.env.NEXT_PUBLIC_KARMA_MINT ?? "";

interface Balance { wallet: string; credits: number; bought: number; spent: number }

async function get<T>(key: string): Promise<T | null> {
  const c = db();
  if (!c) return null;
  const { data, error } = await c.from("wallet_facts").select("v").eq("key", key).maybeSingle();
  if (error) throw new Error(`credits read failed: ${error.message}`);
  return (data?.v as T | undefined) ?? null;
}

async function put(key: string, v: unknown): Promise<void> {
  const c = db();
  if (!c) throw new Error("credits: no store configured");
  const { error } = await c.from("wallet_facts").upsert({ key, v, exp: null, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error(`credits write failed: ${error.message}`);
}

/** Writes `key` only if it doesn't exist yet. False when another writer got there first. */
async function lock(key: string, v: unknown): Promise<boolean> {
  const c = db();
  if (!c) throw new Error("credits: no store configured");
  const { error } = await c.from("wallet_facts").insert({ key, v, exp: null, updated_at: new Date().toISOString() });
  if (!error) return true;
  if (error.code === "23505") return false; // unique violation: already claimed
  throw new Error(`credits write failed: ${error.message}`);
}

export async function creditsOf(wallet: string): Promise<number> {
  return (await get<Balance>(`credits:${wallet}`).catch(() => null))?.credits ?? 0;
}

async function balanceRpc(fn: string, args: Record<string, unknown>): Promise<number | null> {
  const c = db();
  if (!c) throw new Error("credits: no store configured");
  const { data, error } = await c.rpc(fn, args);
  if (error) throw new Error(`credits write failed: ${error.message}`);
  return data === null ? null : Number(data);
}

/** Takes one credit if the wallet has one. False when it doesn't, or the balance couldn't be read: no scan on credit. */
export async function spendCredit(wallet: string): Promise<boolean> {
  return (await balanceRpc("spend_credit", { p_wallet: wallet }).catch(() => null)) !== null;
}

/** Gives back a credit taken for a scan that failed. */
export async function refundCredit(wallet: string): Promise<void> {
  await balanceRpc("refund_credit", { p_wallet: wallet }).catch(() => null);
}

/** A pool can only price $KARMA when $KARMA is its base token, against one of these, with real money in it. */
const PRICE_QUOTES = new Set(["So11111111111111111111111111111111111111112", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);
const MIN_POOL_USD = 1000;
interface DexPair { priceUsd?: string; liquidity?: { usd?: number }; baseToken?: { address?: string }; quoteToken?: { address?: string } }

/**
 * USD per whole $KARMA: pump.fun's own market cap over supply (the bonding curve has no DEX pair), DexScreener after.
 * Anyone can create a pool holding $KARMA at any price, so no qualifying pool means no price and no claim.
 */
export async function karmaPriceUsd(): Promise<number | null> {
  if (!MINT) return null;
  const key = `karma_px:${MINT}`;
  const hit = await serverCache.get<number>(key);
  if (hit !== undefined) return hit;
  let px: number | null = null;
  try {
    const res = await pumpFrontFetch(`https://frontend-api-v3.pump.fun/coins-v2/${MINT}`, 6000);
    const d = res?.ok ? ((await res.json()) as { usd_market_cap?: number; total_supply?: number }) : null;
    if (d?.usd_market_cap && d.total_supply) px = d.usd_market_cap / (d.total_supply / 1e6);
  } catch {}
  if (!px) {
    try {
      const pairs = await fetchJson<DexPair[]>(`https://api.dexscreener.com/token-pairs/v1/solana/${MINT}`, {}, { retries: 2, timeoutMs: 5000 });
      const best = (pairs ?? [])
        .filter((p) => p.baseToken?.address === MINT && PRICE_QUOTES.has(p.quoteToken?.address ?? "") && (p.liquidity?.usd ?? 0) >= MIN_POOL_USD)
        .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
      const n = Number(best?.priceUsd);
      px = Number.isFinite(n) && n > 0 ? n : null;
    } catch {}
  }
  if (px && px > 0) await serverCache.set(key, px, 300);
  return px && px > 0 ? px : null;
}

/** $KARMA held, in USD, that makes a wallet a holder: holders read every stored coin scan free. */
export const HOLDER_USD = Number(process.env.KARMA_HOLDER_USD ?? 5);

/** USD value of the $KARMA a wallet holds (all token accounts, both token programs). Cached 5 min. Null when unknown. */
export async function karmaHoldingUsd(wallet: string): Promise<number | null> {
  if (!MINT) return null;
  const key = `karma_hold:${wallet}`;
  const hit = await serverCache.get<number | null>(key);
  if (hit !== undefined) return hit;
  let usd: number | null = null;
  try {
    const [res, price] = await Promise.all([
      serverRpc.call<{ value: { account: { data: { parsed: { info: { tokenAmount: { uiAmount: number | null } } } } } }[] }>("getTokenAccountsByOwner", [wallet, { mint: MINT }, { encoding: "jsonParsed" }]),
      karmaPriceUsd(),
    ]);
    const bal = res.value.reduce((a, x) => a + (x.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0);
    usd = price === null ? null : bal * price;
  } catch {}
  await serverCache.set(key, usd, 300);
  return usd;
}

interface TokenBal { owner?: string; mint: string; uiTokenAmount: { uiAmount: number | null } }
interface ParsedTx {
  meta: { err: unknown; preTokenBalances?: TokenBal[]; postTokenBalances?: TokenBal[] } | null;
  blockTime: number | null;
  transaction?: { message?: { accountKeys?: Array<{ pubkey: string; signer: boolean }> } };
}

/** How far back a claim looks: payments older than this need a hand fix. */
const CLAIM_DAYS = 30;

/** A payment this new may not have a candle yet: it's priced at the current price, which is its price give or take. */
const JUST_SENT_S = 15 * 60;
/** How long a quiet coin's last close still counts as its price. */
const CARRY_S = 7 * 86400;

/**
 * What one $KARMA of a payment is worth: the lower of now and the hour it was sent (that candle's lower of open and
 * close, so one wick can't set it). Waiting for a spike to claim earns nothing. Null when the send-time price is unknown:
 * the payment stays unclaimed rather than being guessed.
 */
export function paymentPrice(spot: number, candles: Array<{ t: number; o: number; c: number }>, at: number | null, now: number): number | null {
  if (at === null) return null;
  const hour = at - (at % 3600);
  // An hour nobody traded has no candle: the price then is the last close before it.
  const last = candles.filter((c) => c.t <= hour && c.o > 0 && c.c > 0).sort((a, b) => b.t - a.t)[0];
  if (last?.t === hour) return Math.min(spot, last.o, last.c);
  if (now - at <= JUST_SENT_S) return spot;
  return last && hour - last.t <= CARRY_S ? Math.min(spot, last.c) : null;
}

async function karmaCandles(from: number, to: number): Promise<Array<{ t: number; o: number; c: number }>> {
  const coin = await pumpFunCoin(MINT, serverCache).catch(() => null);
  const pump = coin?.created_ms ? await pumpFunCandles(MINT, coin.created_ms, "1h", serverCache).catch(() => []) : [];
  if (pump.some((c) => c.t <= from)) return pump;
  const gmgn = await gmgnKline(MINT, from - 3600, to, "1h", serverCache).catch(() => []);
  return [...pump, ...gmgn.map((c) => ({ ...c, t: c.t - (c.t % 3600) }))];
}

/** Every incoming $KARMA transfer is read once: sender and amount, or null sender when it isn't a payment. */
interface Transfer { from: string | null; karma: number; at: number | null }

async function rows<T>(keys: string[]): Promise<Map<string, T>> {
  const out = new Map<string, T>();
  const c = db();
  if (!c) return out;
  for (let i = 0; i < keys.length; i += 150) {
    const { data, error } = await c.from("wallet_facts").select("key, v").in("key", keys.slice(i, i + 150));
    if (error) throw new Error(`credits read failed: ${error.message}`);
    for (const r of data ?? []) out.set(String(r.key), r.v as T);
  }
  return out;
}

/** The sender and size of one transfer into the treasury, read off the chain once and kept (`xfer:<sig>`). */
async function readTransfer(sig: string): Promise<Transfer | null> {
  const tx = await serverRpc.call<ParsedTx | null>("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "confirmed" }]).catch(() => null);
  if (!tx?.meta) return null; // not visible yet: try on the next claim
  const sums = (xs: TokenBal[] | undefined) => {
    const m = new Map<string, number>();
    for (const b of xs ?? []) if (b.mint === MINT && b.owner) m.set(b.owner, (m.get(b.owner) ?? 0) + (b.uiTokenAmount.uiAmount ?? 0));
    return m;
  };
  const pre = sums(tx.meta.preTokenBalances), post = sums(tx.meta.postTokenBalances);
  const got = (post.get(TREASURY) ?? 0) - (pre.get(TREASURY) ?? 0);
  // The sender is the owner whose $KARMA fell the most; a failed or outgoing transaction is no payment.
  let from: string | null = null, sent = 0;
  for (const owner of new Set([...pre.keys(), ...post.keys()])) {
    const d = (pre.get(owner) ?? 0) - (post.get(owner) ?? 0);
    if (owner !== TREASURY && d > sent) { sent = d; from = owner; }
  }
  // A payment is signed by its sender. A buy or sell through pump.fun or a DEX moves $KARMA out of a pool nobody signs
  // as, so it never counts. (Not a program allowlist: Phantom adds its own guard program to every send.)
  const signed = !!from && (tx.transaction?.message?.accountKeys ?? []).some((k) => k.signer && k.pubkey === from);
  const t: Transfer = tx.meta.err || !signed || got <= 0 || !from ? { from: null, karma: 0, at: tx.blockTime } : { from, karma: Math.min(sent, got), at: tx.blockTime };
  await lock(`xfer:${sig}`, t).catch(() => false);
  return t;
}

/**
 * Credit every unclaimed $KARMA transfer from `wallet` to the treasury in the last CLAIM_DAYS. Transfers are read once
 * and remembered, so a claim costs one signature page per 1,000 payments plus a read of the ones nobody has seen.
 * Also says whether other wallets have unclaimed payments, for the "signed in with the wrong wallet" case.
 */
export async function claimPayments(wallet: string): Promise<{ claimed: Array<{ sig: string; karma: number; usd: number; credits: number }>; pending: number; credits: number; price: number | null; elsewhere: string[] }> {
  if (!MINT || !TREASURY) throw new Error("payments aren't open yet");
  const price = await karmaPriceUsd();
  if (!price) throw new Error("couldn't price $KARMA right now, try again in a minute");
  // Transfers land on the treasury's token account, not its wallet address: read that account's history.
  const accts = await serverRpc.call<{ value: { pubkey: string }[] }>("getTokenAccountsByOwner", [TREASURY, { mint: MINT }, { encoding: "jsonParsed" }]);
  const since = Date.now() / 1000 - CLAIM_DAYS * 86400;
  const sigs: string[] = [];
  for (const { pubkey } of accts.value) {
    let before: string | undefined;
    for (let page = 0; page < 10; page++) {
      const batch = await serverRpc.call<{ signature: string; err: unknown; blockTime: number | null }[]>("getSignaturesForAddress", [pubkey, { limit: 1000, ...(before ? { before } : {}) }]);
      for (const x of batch) if (!x.err && (x.blockTime ?? Infinity) >= since) sigs.push(x.signature);
      if (batch.length < 1000 || (batch.at(-1)?.blockTime ?? Infinity) < since) break;
      before = batch.at(-1)!.signature;
    }
  }
  const [known, paid] = await Promise.all([rows<Transfer>(sigs.map((x) => `xfer:${x}`)), rows<unknown>(sigs.map((x) => `paid:${x}`))]);
  const claimed: Array<{ sig: string; karma: number; usd: number; credits: number }> = [];
  const elsewhere = new Set<string>();
  const nowS = Date.now() / 1000;
  let candles: Array<{ t: number; o: number; c: number }> | null = null;
  let pending = 0;
  for (const sig of sigs) {
    if (paid.has(`paid:${sig}`)) continue;
    const t = known.get(`xfer:${sig}`) ?? (await readTransfer(sig));
    if (!t?.from) continue;
    if (t.from !== wallet) { elsewhere.add(t.from); continue; }
    candles ??= await karmaCandles(Math.floor(since), Math.floor(nowS));
    const valued = paymentPrice(price, candles, t.at, nowS);
    if (valued === null) { pending++; continue; }
    const usd = t.karma * valued;
    const credits = Math.floor(usd / CREDIT_USD);
    // One transaction: the `paid:` row is the claim lock, and the credits land with it or not at all. Two claims racing
    // on one transfer (a double click, a script) both get here, and only the first may credit.
    const c = db();
    if (!c) throw new Error("credits: no store configured");
    const { data: won, error } = await c.rpc("claim_payment", { p_sig: sig, p_wallet: wallet, p_record: { wallet, karma: t.karma, usd, credits, price: valued, spot: price, at: t.at }, p_credits: credits });
    if (error) throw new Error(`credits write failed: ${error.message}`);
    if (!won) continue;
    claimed.push({ sig, karma: t.karma, usd, credits });
  }
  return { claimed, pending, credits: await creditsOf(wallet), price, elsewhere: [...elsewhere].slice(0, 5) };
}

const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** A new API key for `wallet` (shown once; only its hash is stored). `label` names it, e.g. an agent, for revoking. */
export async function issueApiKey(wallet: string, label: string | null = null): Promise<string> {
  const key = `karma_${randomBytes(24).toString("base64url")}`;
  await put(`apikey:${hashKey(key)}`, { wallet, label, created: new Date().toISOString() });
  return key;
}

/** The wallet an API key spends from, or null. */
export async function walletForKey(key: string | null | undefined): Promise<string | null> {
  if (!key || !key.startsWith("karma_")) return null;
  return (await get<{ wallet: string }>(`apikey:${hashKey(key)}`).catch(() => null))?.wallet ?? null;
}

/** A wallet's API keys, by a short id: never the key itself, which isn't stored. */
export async function listApiKeys(wallet: string): Promise<Array<{ id: string; label: string | null; created: string | null }>> {
  const c = db();
  if (!c) return [];
  const { data, error } = await c.from("wallet_facts").select("key, v").like("key", "apikey:%").eq("v->>wallet", wallet);
  if (error) throw new Error(`credits read failed: ${error.message}`);
  return (data ?? []).map((r) => {
    const v = r.v as { label?: string | null; created?: string | null };
    return { id: String(r.key).slice("apikey:".length, "apikey:".length + 12), label: v.label ?? null, created: v.created ?? null };
  });
}

/** Deletes one of this wallet's keys. False when the id isn't one of its keys. */
export async function revokeApiKey(wallet: string, id: string): Promise<boolean> {
  const c = db();
  if (!c) throw new Error("credits: no store configured");
  if (!/^[0-9a-f]{12}$/.test(id)) return false;
  const { data, error } = await c.from("wallet_facts").delete().like("key", `apikey:${id}%`).eq("v->>wallet", wallet).select("key");
  if (error) throw new Error(`credits write failed: ${error.message}`);
  return (data?.length ?? 0) > 0;
}

/** The key a request carries: `Authorization: Bearer karma_…` or `x-karma-key`. */
export function keyFrom(h: Headers): string | null {
  const auth = h.get("authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7).trim();
  return h.get("x-karma-key");
}

/**
 * Crawlers and AI agents (Googlebot, GPTBot, ChatGPT-User, Claude-User, Perplexity…), by the name they send. A fixed
 * list on purpose: each name is its own allowance, so a pattern would hand one to every name a script makes up.
 */
export const CRAWLER = /googlebot|google-inspectiontool|bingbot|applebot|gptbot|oai-searchbot|chatgpt-user|claudebot|claude-user|claude-searchbot|anthropic|perplexity|bytespider|ccbot|duckduckbot|yandex|baiduspider|amazonbot|facebookexternalhit|meta-externalagent|twitterbot|slackbot|discordbot|telegrambot|whatsapp|ahrefsbot|semrushbot|mj12bot|petalbot|dotbot/i;
/** Not a browser: curl, python, node, Go… */
export const isScript = (ua: string) => !/mozilla\//i.test(ua);
/** Free fresh scans a day for a crawler family or a script's IP, before the API pitch. */
export const BOT_FREE_DAILY = Number(process.env.KARMA_BOT_FREE_DAILY ?? 5);

/**
 * Who a machine is, for its free allowance: a crawler counts by family (Googlebot spreads over dozens of IPs, so per
 * IP would multiply its allowance), a script by IP. Null for a browser.
 */
export function botSubject(ua: string, ip: string): string | null {
  const m = ua.match(CRAWLER);
  if (m) return `bot:${m[0].toLowerCase()}`;
  return isScript(ua) ? `script:${ip}` : null;
}
