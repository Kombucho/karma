import { PUMP_FUN_PROGRAM, PUMP_SWAP_PROGRAM } from "../constants";
import { gtJson } from "./geckoterminal";
import { pumpFunCurveAddress } from "./pumpfun";
import type { SignatureInfo, SolanaRpc } from "./solana";

/**
 * Find any Solana coin's launch transaction, whatever launchpad it came from.
 *
 * pump.fun coins are found through the dev's history (launch-check.ts). Everything else starts from GeckoTerminal:
 *   1. the coin's earliest pool and the second it was created;
 *   2. the slot for that second, by binary search on block times (~25 cheap calls), then the few blocks around it,
 *      and the transaction there that touches the pool or the mint;
 *   3. if that transaction is a MIGRATION (a launchpad curve graduating into an AMM, e.g. Meteora's bonding curve
 *      into DAMM v2), the pool GeckoTerminal lists isn't the launch: the migration names the launch curve, and that
 *      curve's oldest transaction is the launch. Curves only live through the bonding phase, so their history is
 *      short enough to walk to the start.
 *   4. a PumpSwap transaction is never the launch. The pool's first buy after graduation logs Buy/Swap, not
 *      "Instruction: Migrate", and it is not the pump.fun Create. The create is that instruction — the earliest
 *      signature on the bonding curve — and the curve's address does not depend on the quote token.
 * The result says which it found, so the page can say "launch" or "first pool".
 */

/** Launchpad curve programs: an account they own in a migration transaction is the launch curve. */
export const LAUNCHPAD_PROGRAMS: Record<string, string> = {
  dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN: "Meteora bonding curve",
  LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj: "Raydium LaunchLab",
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P": "pump.fun",
  MoonCVVNZFSYkqNXP6bxHLPL6QQJiMagDL3qcqUQTrG: "Moonshot",
};

interface ParsedKey { pubkey: string; signer?: boolean }
export interface CreationTx {
  slot: number;
  blockTime: number;
  meta: { logMessages?: string[]; err: unknown };
  transaction: { message: { accountKeys: ParsedKey[]; instructions: unknown[] }; signatures: string[] };
}
export interface Creation {
  signature: string;
  tx: CreationTx;
  kind: "launch" | "first_pool";
  launchpad: string | null;
  pool: string | null;
}

interface GtPool { id: string; attributes: { pool_created_at: string | null }; relationships: { dex: { data: { id: string } } } }

async function earliestPool(mint: string): Promise<{ pool: string; at: number; dex: string } | null> {
  const j = await gtJson<{ data: GtPool[] }>(`/networks/solana/tokens/${mint}/pools?page=1`).catch(() => null);
  const pools = (j?.data ?? [])
    .filter((p) => p.attributes.pool_created_at)
    .map((p) => ({ pool: p.id.replace(/^solana_/, ""), at: Math.floor(new Date(p.attributes.pool_created_at!).getTime() / 1000), dex: p.relationships.dex.data.id }))
    .sort((a, b) => a.at - b.at);
  return pools[0] ?? null;
}

/** The dex id of the coin's earliest pool, or null. One HTTP call, no block walk. */
export async function launchDex(mint: string): Promise<string | null> {
  const pool = await earliestPool(mint);
  return pool?.dex ?? null;
}

/** First non-skipped slot at or after `s` and its block time. */
async function timeAt(rpc: SolanaRpc, s: number): Promise<[number, number] | null> {
  for (let k = 0; k < 20; k++) {
    const t = await rpc.call<number | null>("getBlockTime", [s + k]).catch(() => null);
    if (t) return [s + k, t];
  }
  return null;
}

/** The first slot whose block time is ≥ `target`. */
export async function slotAtTime(rpc: SolanaRpc, target: number): Promise<number | null> {
  let hi = await rpc.call<number>("getSlot", [{ commitment: "finalized" }]).catch(() => null);
  if (!hi) return null;
  const top = await timeAt(rpc, hi - 30);
  if (!top) return null;
  let lo = hi - Math.ceil((top[1] - target) / 0.4);
  for (let step = 5000, i = 0; i < 12; step *= 2, i++) {
    const t = await timeAt(rpc, lo);
    if (!t) return null;
    if (t[1] < target) break;
    lo -= step;
  }
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    const t = await timeAt(rpc, mid);
    if (!t) return null;
    if (t[1] >= target) hi = mid;
    else lo = mid;
  }
  return hi;
}

interface BlockTx { transaction: { message: { accountKeys: string[] }; signatures: string[] }; meta: { logMessages?: string[]; err: unknown; loadedAddresses?: { writable: string[]; readonly: string[] } } | null }

const keysOf = (t: BlockTx) => [...t.transaction.message.accountKeys, ...(t.meta?.loadedAddresses?.writable ?? []), ...(t.meta?.loadedAddresses?.readonly ?? [])];

async function parsedTx(rpc: Pick<SolanaRpc, "call">, sig: string): Promise<CreationTx | null> {
  return rpc.call<CreationTx | null>("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1 }]).catch(() => null);
}

/** "Instruction: Create" / "CreateV2" on pump.fun. Not the ATA program's "CreateIdempotent", and not a PumpSwap buy. */
const PUMP_CREATE_LOG = /Instruction: Create(?:V2)?(?:\s|$)/;

export function isPumpFunCreate(tx: { meta: { logMessages?: string[] } | null }): boolean {
  return (tx.meta?.logMessages ?? []).some((l) => PUMP_CREATE_LOG.test(l));
}

function accountKeysOf(tx: CreationTx): string[] {
  const loaded = (tx.meta as { loadedAddresses?: { writable?: string[]; readonly?: string[] } }).loadedAddresses;
  return [
    ...tx.transaction.message.accountKeys.map((k) => k.pubkey),
    ...(loaded?.writable ?? []),
    ...(loaded?.readonly ?? []),
  ];
}

/** A PumpSwap buy or swap. Graduation's first pool trade looks like this and is not the coin's create. */
export function isPumpSwapTx(tx: CreationTx): boolean {
  return accountKeysOf(tx).includes(PUMP_SWAP_PROGRAM) && !isPumpFunCreate(tx);
}

const SIG_PAGE = 1000;
const MAX_SIG_PAGES = 25;
/** Same-slot buys sit next to the create. A handful of the earliest signatures is enough to reach the Create. */
const CREATE_LOOKBACK = 12;

/**
 * The pump.fun Create on `account`, paging getSignaturesForAddress to the start of its history.
 * One page is the newest 1000: on a curve that graduated and kept a few later signatures, that page
 * ends during the bonding phase and does not contain the create (DacityCoin, 15 Oct 2026: 1675 signatures
 * on the curve, create on the second page). A full last page means the walk hit the cap before the start,
 * so nothing in it is treated as the create.
 */
async function createOnAccount(rpc: Pick<SolanaRpc, "getSignatures" | "call">, account: string, mint: string): Promise<{ signature: string; tx: CreationTx } | null> {
  let before: string | undefined;
  let oldest: SignatureInfo[] | null = null;
  let reached = false;
  for (let p = 0; p < MAX_SIG_PAGES; p++) {
    const sigs = await rpc.getSignatures(account, before, SIG_PAGE).catch(() => null);
    if (!sigs) return null;
    if (!sigs.length) {
      reached = true;
      break;
    }
    oldest = sigs;
    if (sigs.length < SIG_PAGE) {
      reached = true;
      break;
    }
    before = sigs[sigs.length - 1]!.signature;
  }
  if (!reached || !oldest?.length) return null;
  let looked = 0;
  for (const s of [...oldest].reverse()) {
    if (s.err) continue;
    if (looked++ >= CREATE_LOOKBACK) break;
    const tx = await parsedTx(rpc, s.signature);
    if (!tx || tx.meta.err) continue;
    if (!accountKeysOf(tx).includes(mint)) continue;
    if (isPumpFunCreate(tx)) return { signature: s.signature, tx };
  }
  return null;
}

/**
 * The pump.fun create transaction. The bonding-curve PDA is ["bonding-curve", mint] for every quote,
 * SOL or otherwise (DacityCoin's TTWO curve is that PDA). Its oldest Create instruction is the launch.
 * When that account can't be walked, the mint's own earliest Create is the same transaction.
 */
export async function findPumpCreate(rpc: Pick<SolanaRpc, "getSignatures" | "call">, mint: string): Promise<{ signature: string; tx: CreationTx } | null> {
  const curve = await pumpFunCurveAddress(mint).catch(() => null);
  if (curve) {
    const onCurve = await createOnAccount(rpc, curve, mint);
    if (onCurve) return onCurve;
  }
  if (!mint.endsWith("pump")) return null;
  return createOnAccount(rpc, mint, mint);
}

/** Walk an account's signatures back to its first one (bounded: launch curves are short-lived). */
async function oldestSignature(rpc: SolanaRpc, account: string, maxPages = 25): Promise<string | null> {
  let before: string | undefined;
  let oldest: string | null = null;
  for (let p = 0; p < maxPages; p++) {
    const sigs = await rpc.getSignatures(account, before, 1000).catch(() => null);
    if (!sigs?.length) break;
    oldest = sigs.at(-1)!.signature;
    if (sigs.length < 1000) return oldest;
    before = oldest;
  }
  return null; // history longer than the cap: not a launch curve, or too busy to walk
}

export async function findCreationAnywhere(rpc: SolanaRpc, mint: string): Promise<Creation | null> {
  const first = await earliestPool(mint);
  if (!first) return null;
  const slot = await slotAtTime(rpc, first.at);
  if (!slot) return null;

  // The pool's creation is in one of the blocks within a second or two of its timestamp.
  let hit: BlockTx | null = null;
  for (let s = slot - 3; s <= slot + 4 && !hit; s++) {
    const b = await rpc
      .call<{ transactions: BlockTx[] } | null>("getBlock", [s, { encoding: "json", maxSupportedTransactionVersion: 1, transactionDetails: "full", rewards: false }])
      .catch(() => null);
    hit = b?.transactions.find((t) => !t.meta?.err && keysOf(t).includes(first.pool) && keysOf(t).includes(mint)) ?? null;
  }
  if (!hit) return null;

  const logs = hit.meta?.logMessages ?? [];
  const migration = logs.some((l) => /Instruction: Migrat/i.test(l));
  if (migration) {
    // The launch curve is the account in the migration owned by a launchpad program.
    const keys = keysOf(hit);
    const infos = await rpc
      .call<{ value: Array<{ owner: string } | null> }>("getMultipleAccounts", [keys.slice(0, 100), { encoding: "base64", dataSlice: { offset: 0, length: 0 } }])
      .catch(() => null);
    const curves = keys.filter((k, i) => infos?.value[i] && LAUNCHPAD_PROGRAMS[infos.value[i]!.owner] && !LAUNCHPAD_PROGRAMS[k]);
    for (const curve of curves) {
      const owner = infos!.value[keys.indexOf(curve)]!.owner;
      // pump.fun: the oldest signature can be a same-slot buy. The launch is the Create instruction.
      if (owner === PUMP_FUN_PROGRAM) {
        const pump = await createOnAccount(rpc, curve, mint);
        if (pump) return { signature: pump.signature, tx: pump.tx, kind: "launch", launchpad: "pump.fun", pool: curve };
        continue;
      }
      const sig = await oldestSignature(rpc, curve);
      if (!sig) continue;
      const tx = await parsedTx(rpc, sig);
      if (!tx || tx.meta.err) continue;
      if (!tx.transaction.message.accountKeys.some((k) => k.pubkey === mint)) continue;
      return { signature: sig, tx, kind: "launch", launchpad: LAUNCHPAD_PROGRAMS[owner], pool: curve };
    }
  }
  const sig = hit.transaction.signatures[0];
  const tx = await parsedTx(rpc, sig);
  if (!tx) return null;
  // PumpSwap's first buy is graduation, not creation, even when the logs never say "Migrate".
  if (isPumpSwapTx(tx)) {
    const pump = await findPumpCreate(rpc, mint).catch(() => null);
    if (pump) return { signature: pump.signature, tx: pump.tx, kind: "launch", launchpad: "pump.fun", pool: first.pool };
    return null;
  }
  return { signature: sig, tx, kind: migration ? "first_pool" : "launch", launchpad: null, pool: first.pool };
}
