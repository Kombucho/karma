import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";
import { fetchJson } from "./http";
import { serverCache, serverRpc } from "./registry";

/**
 * Scan credits, paid in $KARMA. A wallet sends $KARMA to the treasury; Karma reads the transfer off the chain and
 * credits the sender at CREDIT_USD a fresh scan, priced at claim time. Each transfer is claimed once. Credits pay
 * for fresh scans past the free daily allowance, on the site (signed-in wallet) and on the API (key).
 *
 * Rows live in wallet_facts: `credits:<wallet>` (balance), `paid:<signature>` (a claimed transfer, never reused),
 * `apikey:<sha256 of the key>` (the wallet a key spends from). No expiry.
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

async function add(wallet: string, n: number): Promise<number> {
  const b = (await get<Balance>(`credits:${wallet}`)) ?? { wallet, credits: 0, bought: 0, spent: 0 };
  const next = { ...b, credits: b.credits + n, bought: b.bought + Math.max(0, n), spent: b.spent + Math.max(0, -n) };
  await put(`credits:${wallet}`, next);
  return next.credits;
}

/** One fresh scan paid. Best effort: a failed write lets the scan through rather than failing it. */
export async function spendCredit(wallet: string): Promise<void> {
  await add(wallet, -1).catch(() => undefined);
}

/** USD per whole $KARMA: pump.fun's own market cap over supply (the bonding curve has no DEX pair), DexScreener after. */
export async function karmaPriceUsd(): Promise<number | null> {
  if (!MINT) return null;
  const key = `karma_px:${MINT}`;
  const hit = await serverCache.get<number>(key);
  if (hit !== undefined) return hit;
  let px: number | null = null;
  try {
    const d = await fetchJson<{ usd_market_cap?: number; total_supply?: number }>(`https://frontend-api-v3.pump.fun/coins-v2/${MINT}`, {}, { retries: 2, timeoutMs: 6000 });
    if (d.usd_market_cap && d.total_supply) px = d.usd_market_cap / (d.total_supply / 1e6);
  } catch {}
  if (!px) {
    try {
      const pairs = await fetchJson<{ priceUsd?: string; liquidity?: { usd?: number } }[]>(`https://api.dexscreener.com/token-pairs/v1/solana/${MINT}`, {}, { retries: 2, timeoutMs: 5000 });
      const best = [...(pairs ?? [])].sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
      px = best?.priceUsd ? Number(best.priceUsd) : null;
    } catch {}
  }
  if (px && px > 0) await serverCache.set(key, px, 300);
  return px && px > 0 ? px : null;
}

interface TokenBal { owner?: string; mint: string; uiTokenAmount: { uiAmount: number | null } }
interface ParsedTx { meta: { err: unknown; preTokenBalances?: TokenBal[]; postTokenBalances?: TokenBal[] } | null; blockTime: number | null }

/**
 * Credit every unclaimed $KARMA transfer from `wallet` to the treasury among the treasury's last 100 token movements.
 * Returns what was found and the new balance.
 */
export async function claimPayments(wallet: string): Promise<{ claimed: Array<{ sig: string; karma: number; usd: number; credits: number }>; credits: number; price: number | null }> {
  if (!MINT || !TREASURY) throw new Error("payments aren't open yet");
  const price = await karmaPriceUsd();
  if (!price) throw new Error("couldn't price $KARMA right now, try again in a minute");
  // Transfers land on the treasury's token account, not its wallet address: read that account's history.
  const accts = await serverRpc.call<{ value: { pubkey: string }[] }>("getTokenAccountsByOwner", [TREASURY, { mint: MINT }, { encoding: "jsonParsed" }]);
  const claimed: Array<{ sig: string; karma: number; usd: number; credits: number }> = [];
  for (const { pubkey } of accts.value) {
    const sigs = await serverRpc.call<{ signature: string; err: unknown }[]>("getSignaturesForAddress", [pubkey, { limit: 100 }]);
    for (const s of sigs) {
      if (s.err) continue;
      if (await get(`paid:${s.signature}`)) continue;
      const tx = await serverRpc.call<ParsedTx | null>("getTransaction", [s.signature, { encoding: "jsonParsed", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]).catch(() => null);
      if (!tx?.meta || tx.meta.err) continue;
      const delta = (owner: string) => {
        const sum = (xs: TokenBal[] | undefined) => (xs ?? []).filter((b) => b.mint === MINT && b.owner === owner).reduce((a, b) => a + (b.uiTokenAmount.uiAmount ?? 0), 0);
        return sum(tx.meta!.postTokenBalances) - sum(tx.meta!.preTokenBalances);
      };
      const sent = -delta(wallet), got = delta(TREASURY);
      if (sent <= 0 || got <= 0) continue; // someone else's payment, or not a payment
      const karma = Math.min(sent, got);
      const usd = karma * price;
      const credits = Math.floor(usd / CREDIT_USD);
      // Insert, never upsert: the row's primary key is the claim lock. Two claims racing on one transfer (a double
      // click, a script) both get here, and only the insert that lands first may credit.
      if (!(await lock(`paid:${s.signature}`, { wallet, karma, usd, credits, price, at: tx.blockTime }))) continue;
      if (credits > 0) await add(wallet, credits);
      claimed.push({ sig: s.signature, karma, usd, credits });
    }
  }
  return { claimed, credits: await creditsOf(wallet), price };
}

const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");

/** A new API key for `wallet` (shown once; only its hash is stored). */
export async function issueApiKey(wallet: string): Promise<string> {
  const key = `karma_${randomBytes(24).toString("base64url")}`;
  await put(`apikey:${hashKey(key)}`, { wallet, created: new Date().toISOString() });
  return key;
}

/** The wallet an API key spends from, or null. */
export async function walletForKey(key: string | null | undefined): Promise<string | null> {
  if (!key || !key.startsWith("karma_")) return null;
  return (await get<{ wallet: string }>(`apikey:${hashKey(key)}`).catch(() => null))?.wallet ?? null;
}

/** The key a request carries: `Authorization: Bearer karma_…` or `x-karma-key`. */
export function keyFrom(h: Headers): string | null {
  const auth = h.get("authorization");
  if (auth?.startsWith("Bearer ")) return auth.slice(7).trim();
  return h.get("x-karma-key");
}

/** Crawlers and AI agents (Googlebot, GPTBot, ChatGPT-User, Claude-User, Perplexity…), by the name they send. */
export const CRAWLER = /googlebot|google-inspectiontool|bingbot|applebot|gptbot|oai-searchbot|chatgpt-user|claudebot|claude-user|claude-searchbot|anthropic|perplexity|bytespider|ccbot|duckduckbot|yandex|baiduspider|amazonbot|facebookexternalhit|meta-externalagent|twitterbot|slackbot|discordbot|telegrambot|whatsapp|ahrefsbot|semrushbot|mj12bot|petalbot|dotbot|[a-z-]*bot(?=\/)|crawler|spider/i;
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
