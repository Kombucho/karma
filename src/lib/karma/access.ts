import { createHmac, createPublicKey, randomBytes, timingSafeEqual, verify } from "node:crypto";
import { getBase58Encoder } from "@solana/kit";
import { db } from "./db";
import { serverCache } from "./registry";
import { ipBucket } from "./throttle";

/**
 * Karma is free. The only limit is on what costs money to run: a fresh coin scan or a first look at a wallet.
 *   · a coin Karma already read → open to everyone, no limit
 *   · a fresh scan              → FRESH_DAILY a day per IP, bots BOT_FREE_DAILY per family or IP
 *   · owner wallets             → unlimited (KARMA_OWNER_WALLETS)
 * Reopening a coin scanned today costs nothing.
 *
 * Wallet sign-in only keeps a person's checked coins (MY KARMA): an HMAC'd cookie set by signing a message, no
 * transaction. Daily counters live in Supabase (scan_usage); if the table is missing they fall back to per-instance memory.
 */

const num = (v: string | undefined, d: number) => (Number.isFinite(Number(v)) && v !== undefined && v !== "" ? Number(v) : d);

export const FRESH_DAILY = num(process.env.KARMA_FRESH_DAILY, 10);
/** Fresh scans a day for a crawler family or a script's IP. */
const BOT_FREE_DAILY = num(process.env.KARMA_BOT_FREE_DAILY, 5);

const OWNERS = new Set((process.env.KARMA_OWNER_WALLETS ?? "").split(",").map((s) => s.trim()).filter(Boolean));
export const SESSION_COOKIE = "karma_w";
export const SESSION_DAYS = 30;

export interface Access {
  wallet: string | null;
  owner: boolean;
  /** Fresh scans a day (Infinity for the owner). */
  daily: number;
  /** Fresh scans used today. */
  used: number;
  /** The counter's subject: ip:<ip> for people, bot:<family> or script:<ip> for machines. */
  subject: string;
}

// ── session cookie ───────────────────────────────────────────────────────────────────────────────

const LOCAL_SECRET = randomBytes(32).toString("hex");

function secret(): string {
  const s = process.env.KARMA_SESSION_SECRET;
  if (s) return s;
  // Production never signs with anything guessable. Elsewhere a random one: sessions last until the process restarts.
  if (process.env.VERCEL_ENV === "production") throw new Error("KARMA_SESSION_SECRET is not set");
  return LOCAL_SECRET;
}

const mac = (payload: string) => createHmac("sha256", secret()).update(payload).digest("base64url");

export function signSession(wallet: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400;
  return `${wallet}.${exp}.${mac(`${wallet}.${exp}`)}`;
}

/** The wallet a cookie proves, or null if absent, forged or expired. */
export function readSession(value: string | undefined): string | null {
  if (!value) return null;
  const [wallet, exp, sig, extra] = value.split(".");
  if (!wallet || !exp || !sig || extra !== undefined) return null;
  const want = Buffer.from(mac(`${wallet}.${exp}`));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return Number(exp) > Date.now() / 1000 ? wallet : null;
}

/** True when a session cookie proves an owner wallet. */
export const isOwnerSession = (value: string | undefined): boolean => OWNERS.has(readSession(value) ?? "");

// ── sign-in message ──────────────────────────────────────────────────────────────────────────────

export function signInMessage(wallet: string, host: string, issuedAt: string, nonce: string): string {
  return `Karma: sign in to keep your coin checks.\nNo transaction, no fees.\n\nWallet: ${wallet}\nDomain: ${host}\nIssued: ${issuedAt}\nNonce: ${nonce}`;
}

const NONCE_MS = 10 * 60_000;

/** A sign-in nonce: signed, so issuing one stores nothing. */
export function issueNonce(): string {
  const body = `${Date.now().toString(36)}-${randomBytes(12).toString("base64url")}`;
  return `${body}-${mac(`nonce:${body}`)}`;
}

/** True the first time a genuine, unexpired nonce is used. The `read:` key is swept by the expired-row trim. */
export async function spendNonce(nonce: string): Promise<boolean> {
  const cut = nonce.lastIndexOf("-");
  if (cut < 0) return false;
  const body = nonce.slice(0, cut);
  const want = Buffer.from(mac(`nonce:${body}`));
  const got = Buffer.from(nonce.slice(cut + 1));
  if (want.length !== got.length || !timingSafeEqual(want, got)) return false;
  const at = parseInt(body.slice(0, body.indexOf("-")), 36);
  if (!Number.isFinite(at) || Date.now() - at > NONCE_MS) return false;
  const c = db();
  if (!c) return false;
  const { error } = await c.from("wallet_facts").insert({ key: `read:nonce:${body}`, v: { used: true }, exp: new Date(Date.now() + 86400_000).toISOString(), updated_at: new Date().toISOString() });
  return !error;
}

// DER prefix that turns a raw 32-byte ed25519 key into an SPKI key Node can verify with.
const ED25519_SPKI = Buffer.from("302a300506032b6570032100", "hex");

/** True when `signature` (base64) is `wallet`'s ed25519 signature over `message`. */
export function verifyWalletSignature(wallet: string, message: string, signatureB64: string): boolean {
  try {
    const pub = Buffer.from(getBase58Encoder().encode(wallet));
    if (pub.length !== 32) return false;
    const key = createPublicKey({ key: Buffer.concat([ED25519_SPKI, pub]), format: "der", type: "spki" });
    return verify(null, Buffer.from(message, "utf8"), key, Buffer.from(signatureB64, "base64"));
  } catch {
    return false;
  }
}

// ── who's asking ─────────────────────────────────────────────────────────────────────────────────

export const clientIp = (h: Headers): string => ipBucket(h);

/**
 * Crawlers and AI agents (Googlebot, GPTBot, ChatGPT-User, Claude-User, Perplexity…), by the name they send. A fixed
 * list on purpose: each name is its own allowance, so a pattern would hand one to every name a script makes up.
 */
const CRAWLER = /googlebot|google-inspectiontool|bingbot|applebot|gptbot|oai-searchbot|chatgpt-user|claudebot|claude-user|claude-searchbot|anthropic|perplexity|bytespider|ccbot|duckduckbot|yandex|baiduspider|amazonbot|facebookexternalhit|meta-externalagent|twitterbot|slackbot|discordbot|telegrambot|whatsapp|ahrefsbot|semrushbot|mj12bot|petalbot|dotbot/i;

/**
 * Who a machine is, for its allowance: a crawler counts by family (Googlebot spreads over dozens of IPs, so per IP
 * would multiply its allowance), a script by IP. Null for a browser.
 */
export function botSubject(ua: string, ip: string): string | null {
  const m = ua.match(CRAWLER);
  if (m) return `bot:${m[0].toLowerCase()}`;
  return /mozilla\//i.test(ua) ? null : `script:${ip}`;
}

// ── daily counters ───────────────────────────────────────────────────────────────────────────────

const today = () => new Date().toISOString().slice(0, 10);
const memUsage = new Map<string, number>();

async function usedToday(subject: string): Promise<number> {
  const c = db();
  if (c) {
    const { data, error } = await c.from("scan_usage").select("count").eq("subject", subject).eq("day", today()).maybeSingle();
    if (!error) return (data?.count as number | undefined) ?? 0;
  }
  return memUsage.get(`${today()}:${subject}`) ?? 0;
}

/** +1 on today's counter, atomically. The new count. */
async function bumpUsage(subject: string): Promise<number> {
  const c = db();
  if (c) {
    const { data, error } = await c.rpc("bump_scan_usage", { p_subject: subject, p_day: today() });
    if (!error) return Number(data);
  }
  const k = `${today()}:${subject}`;
  if (memUsage.size > 20000) memUsage.clear();
  const n = (memUsage.get(k) ?? 0) + 1;
  memUsage.set(k, n);
  return n;
}

/** −1 on today's counter. Only if nobody moved it meanwhile: a lost give-back costs one scan, never a free one. */
async function releaseUsage(subject: string): Promise<void> {
  const c = db();
  if (c) {
    const day = today();
    const { data, error } = await c.from("scan_usage").select("count").eq("subject", subject).eq("day", day).maybeSingle();
    if (!error) {
      const n = (data?.count as number | undefined) ?? 0;
      if (n > 0) await c.from("scan_usage").update({ count: n - 1 }).eq("subject", subject).eq("day", day).eq("count", n);
      return;
    }
  }
  const k = `${today()}:${subject}`;
  memUsage.set(k, Math.max(0, (memUsage.get(k) ?? 0) - 1));
}

// ── the decision ─────────────────────────────────────────────────────────────────────────────────

export async function resolveAccess(sessionCookie: string | undefined, ip: string, bot: string | null = null): Promise<Access> {
  const wallet = readSession(sessionCookie);
  if (wallet && OWNERS.has(wallet)) return { wallet, owner: true, daily: Infinity, used: 0, subject: `ip:${ip}` };
  const subject = bot ?? `ip:${ip}`;
  return { wallet, owner: false, daily: bot ? BOT_FREE_DAILY : FRESH_DAILY, used: await usedToday(subject), subject };
}

/** A fresh scan counted up front. `refund` gives it back when the scan fails. */
export interface ScanTicket { refund: () => Promise<void> }
const NOT_COUNTED: ScanTicket = { refund: async () => undefined };

/** Counts one fresh scan before it runs. Null when today's are used. Atomic, so parallel requests can't overshoot. */
export async function takeFresh(a: Access): Promise<ScanTicket | null> {
  if (a.owner) return NOT_COUNTED;
  if ((await bumpUsage(a.subject)) <= a.daily) return { refund: () => releaseUsage(a.subject) };
  await releaseUsage(a.subject);
  return null;
}

const passKey = (a: Access, mint: string) => `read:${a.subject}:${mint}:${today()}`;

async function hasPass(k: string): Promise<boolean> {
  if (await serverCache.get(k)) return true;
  const c = db();
  if (!c) return false;
  const { data } = await c.from("wallet_facts").select("key").eq("key", k).maybeSingle();
  if (data) await serverCache.set(k, 1, 3600);
  return !!data;
}

/** Writes today's pass for a coin. False when another request already holds it, so this one must not count again. */
async function claimPass(k: string): Promise<boolean> {
  const c = db();
  if (!c) return true;
  const { error } = await c.from("wallet_facts").insert({ key: k, v: { d: "free" }, exp: new Date(Date.now() + 2 * 86400_000).toISOString(), updated_at: new Date().toISOString() });
  return error?.code !== "23505";
}

async function dropPass(k: string): Promise<void> {
  await serverCache.set(k, 0, 60);
  await db()?.from("wallet_facts").delete().eq("key", k);
}

/**
 * Counts one fresh scan of `mint`, once per visitor per coin per day: the coin page and its panels landing together
 * count as one. Null when today's fresh scans are used.
 */
export async function takeCoin(a: Access, mint: string): Promise<ScanTicket | null> {
  if (a.owner) return NOT_COUNTED;
  const k = passKey(a, mint);
  if (await hasPass(k)) return NOT_COUNTED;
  if (!(await claimPass(k))) return NOT_COUNTED;
  const counted = await takeFresh(a);
  if (!counted) {
    await dropPass(k);
    return null;
  }
  await serverCache.set(k, 1, 86400);
  return { refund: async () => { await counted.refund(); await dropPass(k); } };
}
