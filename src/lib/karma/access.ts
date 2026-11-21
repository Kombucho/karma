import { createHmac, createPublicKey, randomBytes, timingSafeEqual, verify } from "node:crypto";
import { getBase58Encoder } from "@solana/kit";
import { db } from "./db";
import { BOT_FREE_DAILY, HOLDER_USD, creditsOf, karmaHoldingUsd, refundCredit, spendCredit } from "./credits";
import { serverCache } from "./registry";
import { ipBucket } from "./throttle";

/**
 * The gate on coin reads and live wallet scoring.
 *
 * Caller cards, the board and /proof stay open to everyone: they're what gets shared. A coin read:
 *   · $KARMA holders    → every stored scan free (HOLDER_USD+ held by the signed-in wallet or the API key's wallet)
 *   · everyone          → FREE_DAILY coin reads a day per IP (stored or fresh), bots BOT_FREE_DAILY per family or IP
 *   · then              → one credit each, credits bought with $KARMA (lib/karma/credits.ts)
 *   · owner wallets     → unlimited (KARMA_OWNER_WALLETS)
 * A fresh scan, holder or not, is free-allowance-then-credits. Reopening a coin already paid for today is free.
 *
 * The wallet session is an HMAC'd cookie set by signing a message (no transaction). Daily free counters live in
 * Supabase (scan_usage); if the table is missing they fall back to per-instance memory.
 *
 * Master switch: KARMA_GATE=on enforces it. Off, everything stays free, but reads are still counted.
 */

const GATE_ON = process.env.KARMA_GATE === "on";

const num = (v: string | undefined, d: number) => (Number.isFinite(Number(v)) && v !== undefined && v !== "" ? Number(v) : d);

export const FREE_DAILY = num(process.env.KARMA_FREE_DAILY, 2);

const OWNERS = new Set((process.env.KARMA_OWNER_WALLETS ?? "").split(",").map((s) => s.trim()).filter(Boolean));
export const SESSION_COOKIE = "karma_w";
export const SESSION_DAYS = 30;

export interface Access {
  wallet: string | null;
  /** How a fresh scan would be paid for right now. */
  tier: "owner" | "free" | "credit" | "out";
  /** The wallet holds HOLDER_USD+ of $KARMA: stored scans are free to read. */
  holder: boolean;
  holdingUsd: number | null;
  /** Free fresh scans a day (Infinity for the owner). */
  daily: number;
  /** Free fresh scans used today by this IP. */
  used: number;
  /** Paid scans left on the wallet (signed in or by API key). */
  credits: number;
  /** The free-counter subject: ip:<ip> for people, bot:<family> or script:<ip> for machines. */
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

/** How long a session made from an API key lasts: long enough for an agent's visit, short enough that revoking bites. */
export const KEY_SESSION_SECONDS = 3600;

/** A wallet session. `viaKey` marks one made from an API key: it can spend, but can't make or revoke keys. */
export function signSession(wallet: string, viaKey = false): string {
  const exp = Math.floor(Date.now() / 1000) + (viaKey ? KEY_SESSION_SECONDS : SESSION_DAYS * 86400);
  const body = viaKey ? `${wallet}.${exp}.k` : `${wallet}.${exp}`;
  return `${body}.${mac(body)}`;
}

/** The wallet a cookie proves, or null if absent, forged or expired. */
export function readSession(value: string | undefined): string | null {
  if (!value) return null;
  const parts = value.split(".");
  if (parts.length !== 3 && !(parts.length === 4 && parts[2] === "k")) return null;
  const [wallet, exp] = parts;
  const sig = parts.at(-1);
  if (!wallet || !exp || !sig) return null;
  const want = Buffer.from(mac(parts.slice(0, -1).join(".")));
  const got = Buffer.from(sig);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  return Number(exp) > Date.now() / 1000 ? wallet : null;
}

/** True when a session cookie proves an owner wallet. */
export const isOwnerSession = (value: string | undefined): boolean => OWNERS.has(readSession(value) ?? "");

/** True for a valid session that came from an API key rather than a wallet signature. */
export const sessionViaKey = (value: string | undefined): boolean => !!value && value.split(".")[2] === "k" && readSession(value) !== null;

// ── sign-in message ──────────────────────────────────────────────────────────────────────────────

export function signInMessage(wallet: string, host: string, issuedAt: string, nonce: string): string {
  return `Karma: sign in to unlock coin scans.\nNo transaction, no fees.\n\nWallet: ${wallet}\nDomain: ${host}\nIssued: ${issuedAt}\nNonce: ${nonce}`;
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

async function releaseUsage(subject: string): Promise<void> {
  const c = db();
  if (c) {
    const { error } = await c.rpc("release_scan_usage", { p_subject: subject, p_day: today() });
    if (!error) return;
  }
  const k = `${today()}:${subject}`;
  memUsage.set(k, Math.max(0, (memUsage.get(k) ?? 0) - 1));
}

/** A read paid for up front. `refund` gives it back when the work behind it fails. */
export interface ReadTicket { refund: () => Promise<void> }
const NO_CHARGE: ReadTicket = { refund: async () => undefined };

/**
 * Pays for one fresh scan before it runs: the free allowance, then a credit. Null when neither is left. Both steps are
 * atomic in the store, so parallel requests can't all pass on the same last read.
 */
export async function takeFresh(a: Access): Promise<ReadTicket | null> {
  if (a.tier === "owner") return NO_CHARGE;
  if (!GATE_ON) {
    await bumpUsage(a.subject);
    return { refund: () => releaseUsage(a.subject) };
  }
  if (a.tier === "free") {
    if ((await bumpUsage(a.subject)) <= a.daily) return { refund: () => releaseUsage(a.subject) };
    await releaseUsage(a.subject);
  }
  const wallet = a.wallet;
  if (!wallet || !(await spendCredit(wallet))) return null;
  return { refund: () => refundCredit(wallet) };
}

// ── the decision ─────────────────────────────────────────────────────────────────────────────────

export const clientIp = (h: Headers): string => ipBucket(h);

/**
 * Who's asking and what they may do now. `keyWallet` is the wallet behind an API key, when the request carried one.
 * Cheap: one cookie check, one counter read, at most one balance read.
 */
export async function resolveAccess(sessionCookie: string | undefined, ip: string, keyWallet: string | null = null, bot: string | null = null): Promise<Access> {
  const wallet = keyWallet ?? readSession(sessionCookie);
  if (wallet && OWNERS.has(wallet)) return { wallet, tier: "owner", holder: true, holdingUsd: null, daily: Infinity, used: 0, credits: 0, subject: `ip:${ip}` };
  // Machines (crawlers by family, scripts by IP) get their own allowance; people get theirs per IP. An API key is
  // paid use from the first call.
  const subject = bot ?? `ip:${ip}`;
  const daily = bot ? BOT_FREE_DAILY : FREE_DAILY;
  const used = keyWallet ? daily : await usedToday(subject);
  const [credits, holdingUsd] = wallet ? await Promise.all([creditsOf(wallet), karmaHoldingUsd(wallet)]) : [0, null];
  const tier = used < daily ? "free" : credits > 0 ? "credit" : "out";
  return { wallet, tier, holder: !!wallet && holdingUsd !== null && holdingUsd >= HOLDER_USD, holdingUsd, daily, used, credits, subject };
}

/** How reading `mint` would be paid for: a stored scan is free for holders; anything else, the free allowance then credits. */
export function readDecision(a: Access, fresh: boolean): "owner" | "holder" | "free" | "credit" | "out" {
  if (a.tier === "owner") return "owner";
  if (!fresh && a.holder) return "holder";
  return a.tier;
}

/** A paying request: the owner, a $KARMA holder, or one spending a credit. Only these get the paid data plans. */
export const isPaying = (a: Access | null | undefined): boolean => !!a && (a.tier === "owner" || a.tier === "credit" || a.holder);

const readKey = (a: Access, mint: string) => `read:${a.subject}:${mint}:${today()}`;

/**
 * Whether this visitor already paid for `mint` today. Memory first, then the store: the coin page's own panels
 * (/now, /holders, /flow) can land on another server instance than the page did, and must not charge twice.
 */
async function paidToday(a: Access, mint: string): Promise<boolean> {
  const k = readKey(a, mint);
  if (await serverCache.get(k)) return true;
  const c = db();
  if (!c) return false;
  const { data } = await c.from("wallet_facts").select("key").eq("key", k).maybeSingle();
  if (data) await serverCache.set(k, 1, 3600);
  return !!data;
}

/** Writes today's pass for a coin. False when another request already holds it, so this one must not charge again. */
async function claimPass(k: string, d: string): Promise<boolean> {
  const c = db();
  if (!c) return true;
  const { error } = await c.from("wallet_facts").insert({ key: k, v: { d }, exp: new Date(Date.now() + 2 * 86400_000).toISOString(), updated_at: new Date().toISOString() });
  return error?.code !== "23505";
}

async function dropPass(k: string): Promise<void> {
  await serverCache.set(k, 0, 60);
  await db()?.from("wallet_facts").delete().eq("key", k);
}

/**
 * Pays for one read of `mint` before it's served: free allowance, then a credit. A coin already paid for today costs
 * nothing, and the coin page's panels landing together charge once. Null when the visitor can't pay.
 */
export async function takeRead(a: Access, mint: string, fresh: boolean): Promise<ReadTicket | null> {
  if (await paidToday(a, mint)) return NO_CHARGE;
  const d = readDecision(a, fresh);
  // Owners and holders are re-checked on every read; a pass written for them would open the coin to anyone else on
  // the same IP for the day.
  if (d === "owner" || d === "holder") return NO_CHARGE;
  if (GATE_ON && d === "out") return null;
  const k = readKey(a, mint);
  if (!(await claimPass(k, d))) return NO_CHARGE;
  const paid = await takeFresh(a);
  if (!paid) {
    await dropPass(k);
    return null;
  }
  await serverCache.set(k, 1, 86400);
  return { refund: async () => { await paid.refund(); await dropPass(k); } };
}

export const gateOn = () => GATE_ON;
