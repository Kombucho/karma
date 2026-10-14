import type { KV } from "../cache";
import type { SolanaRpc } from "./solana";

/**
 * Which trading terminal placed a swap. A terminal leaves fingerprints in the transaction itself:
 *   relayer:    it pays its users' gas, so it is the fee payer while the trader only signs (Fomo).
 *   fee_wallet: it skims a share of every trade with a System transfer to its own wallet, inside the swap.
 *   program:    it routes the swap through its own on-chain program.
 * A fingerprint only counts when many unrelated traders share it (scripts/terminals-study.ts measures that);
 * a name is attached only with evidence that can be checked on-chain, otherwise it stays null ("unnamed terminal").
 */

export interface Terminal {
  id: string;
  name: string | null;
  kind: "fee_wallet" | "relayer" | "program";
  address: string;
  evidence: string;
  /** Distinct front-running traders seen using it in the study sample (scripts/terminals-study.ts). */
  traders_seen: number;
}

/** Jito's tip accounts: paying one buys block priority, it says nothing about the app that built the trade. */
export const JITO_TIP_ACCOUNTS = new Set([
  "96gYZGLnJYVFmbjzopPSU6QiEV5fGqZNyN9nmNhvrZU5",
  "HFqU5x63VTqvQss8hp11i4wVV8bD44PvwucfZ2bU7gRe",
  "Cw8CFyM9FkoMi7K7Crf6HNQqf4uEMzpKw6QNghXLvLkY",
  "ADaUMid9yfUytqMBgopwjb2DTLSokTSzL1zt6iGPaS49",
  "DfXygSm4jCyNCybVYYK6DwvWqjKee8pbDmJGcLWNDXjh",
  "ADuUkR4vqLUMWXxW9gh6D6L8pMSawimctcNZ5pGwDcEt",
  "DttWaMuVvTiduZRnguLF7jNxTgiMBZ1hyAumKUiL2KRL",
  "3AVi9Tg9Uo68tJfuvoKvqKNWKkC5wPdSSdeBnizKZ6jT",
]);

/** Programs every swap touches whoever built it: plumbing and public DEXes/aggregators, never a terminal. */
export const STANDARD_PROGRAMS: Record<string, string> = {
  "11111111111111111111111111111111": "System",
  TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA: "SPL Token",
  TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb: "Token-2022",
  ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL: "Associated Token Account",
  ComputeBudget111111111111111111111111111111: "Compute Budget",
  MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr: "Memo",
  Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo: "Memo v1",
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P": "pump.fun",
  pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA: "PumpSwap",
  pfeeUxB6jkeY1Hxd7CsFCAjcbHA9rWtchMGdZ6VojVZ: "pump.fun fees",
  JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4: "Jupiter v6",
  LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo: "Meteora DLMM",
  Eo7WjKq67rjJQSZxS6z3YkapzY3eMj6Xy8X5EQVn5UaB: "Meteora pools",
  cpamdpZCGKUy5JxQXB4dcpGPiikHawvSWAd6mEn1sGG: "Meteora DAMM v2",
  dbcij3LWUppWqq96dh6gJWwBifmcGfLSB5D4DuSMaqN: "Meteora DBC",
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": "Raydium AMM v4",
  CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK: "Raydium CLMM",
  CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C: "Raydium CPMM", // security.txt: raydium-cp-swap
  LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj: "Raydium LaunchLab",
  whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc: "Orca Whirlpool",
  // Routers and venues named by their own on-chain metadata (read by scripts/terminals-study.ts, 2026-10-14):
  DF1ow4tspfHX9JwWJsAb9epbkA8hmpSEAtxXy1V27QBH: "swap_orchestrator router", // Anchor IDL name
  proVF4pMXVaYqmy4NjniPh4pqKNfMmsihgd4wdkCX3u: "OKX DEX Router", // Anchor IDL name
  REALQqNEomY6cQGZJUGwywTBD2UmDT32rZcNnfxQ5N2: "Byreal CLMM", // security.txt: byreal-clmm
  "9H6tua7jkLhdm3w8BvgpTn5LZNU7g4ZynDmCiNN3q6Rp": "HumidiFi", // security.txt: HumidiFi (temporal.xyz)
  MNFSTqtC93rEfYHB6hF82sKdZpUDFWkViLByLd1k1Ms: "Manifest", // security.txt: manifest (manifest.trade)
  L2TExMFKdjpN9kozasaurPirfHy9P8sbXoAN1qA3S95: "Lighthouse", // security.txt: Lighthouse Protocol (tx assertion guard, not a terminal)
  FqGg2Y1FNxMiGd51Q6UETixQWkF5fB92MysbYogRJb3P: "Hawksight", // security.txt: Hawksight Index Yield Farming
};

/** Program accounts that can gain lamports in passing (rent, sysvars): never a fee wallet. */
const NEVER_RECIPIENT = new Set([
  "SysvarRent111111111111111111111111111111111",
  "SysvarC1ock11111111111111111111111111111111",
  "So11111111111111111111111111111111111111112",
]);

/** A fee is a skim, not the trade: 0.0001–0.5 SOL. */
export const FEE_MIN_LAMPORTS = 100_000;
export const FEE_MAX_LAMPORTS = 500_000_000;

/**
 * One swap boiled down to what fingerprints a terminal. Raw on purpose (no judgement about which programs are
 * standard), so a better program list never needs a re-fetch. Cached forever: a finalized tx never changes.
 */
export interface TxFacts {
  fee_payer: string;
  signers: string[];
  /** System transfers inside the tx (top-level and inner). */
  transfers: Array<{ from: string; to: string; lamports: number }>;
  /** Every account whose SOL balance changed, with the change. */
  deltas: Array<{ account: string; lamports: number }>;
  top_programs: string[];
  inner_programs: string[];
  /** Accounts handed to each program's instructions (top-level and inner). */
  program_accounts: Record<string, string[]>;
  memos: string[];
  /** "Program log:" lines, prefixed with the first 6 chars of the program that logged them (max 30). */
  logs: string[];
  failed: boolean;
}

interface ParsedIx {
  programId: string;
  program?: string;
  parsed?: unknown;
  accounts?: string[];
}

interface ParsedTx {
  blockTime: number | null;
  meta: {
    err: unknown;
    preBalances: number[];
    postBalances: number[];
    innerInstructions?: Array<{ index: number; instructions: ParsedIx[] }>;
    logMessages?: string[] | null;
  } | null;
  transaction: {
    message: {
      accountKeys: Array<{ pubkey: string; signer: boolean; writable: boolean }>;
      instructions: ParsedIx[];
    };
  };
}

/** Aggregators route a swap through the venues; their own accounts include a terminal's commission account. */
const ROUTERS = new Set(["JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4", "DF1ow4tspfHX9JwWJsAb9epbkA8hmpSEAtxXy1V27QBH", "proVF4pMXVaYqmy4NjniPh4pqKNfMmsihgd4wdkCX3u"]);
const PLUMBING = new Set(["System", "SPL Token", "Token-2022", "Associated Token Account", "Compute Budget", "Memo", "Memo v1"]);
/** Venue programs (curves, AMMs) whose instruction accounts are pools, protocol fee and creator vaults, not people. */
const DEX = new Set(Object.keys(STANDARD_PROGRAMS).filter((p) => !PLUMBING.has(STANDARD_PROGRAMS[p]) && !ROUTERS.has(p)));

export function factsOf(tx: ParsedTx): TxFacts {
  const keys = tx.transaction.message.accountKeys.map((k) => k.pubkey);
  const all: ParsedIx[] = [...tx.transaction.message.instructions, ...(tx.meta?.innerInstructions ?? []).flatMap((g) => g.instructions)];
  const transfers: TxFacts["transfers"] = [];
  const programAccounts = new Map<string, Set<string>>();
  const memos: string[] = [];
  for (const ix of all) {
    if (ix.program === "system" && ix.parsed && typeof ix.parsed === "object") {
      const p = ix.parsed as { type?: string; info?: { source?: string; destination?: string; lamports?: number } };
      if ((p.type === "transfer" || p.type === "transferWithSeed") && p.info?.source && p.info.destination)
        transfers.push({ from: p.info.source, to: p.info.destination, lamports: Number(p.info.lamports ?? 0) });
    }
    if (ix.program === "spl-memo" && typeof ix.parsed === "string") memos.push(ix.parsed.slice(0, 200));
    if (ix.accounts?.length) {
      const set = programAccounts.get(ix.programId) ?? new Set<string>();
      ix.accounts.forEach((a) => set.add(a));
      programAccounts.set(ix.programId, set);
    }
  }
  const pre = tx.meta?.preBalances ?? [];
  const post = tx.meta?.postBalances ?? [];
  const deltas = keys.map((account, i) => ({ account, lamports: (post[i] ?? 0) - (pre[i] ?? 0) })).filter((d) => d.lamports !== 0);
  const uniq = (xs: string[]) => [...new Set(xs)];
  // Log lines between "Program X invoke" and its end belong to X.
  const logs: string[] = [];
  const stack: string[] = [];
  for (const line of tx.meta?.logMessages ?? []) {
    const inv = /^Program (\w+) invoke/.exec(line);
    if (inv) stack.push(inv[1]);
    else if (/^Program \w+ (success|failed)/.test(line)) stack.pop();
    else if (line.startsWith("Program log:") && stack.length && logs.length < 30) logs.push(`${stack[stack.length - 1].slice(0, 6)}: ${line.slice(13, 140)}`);
  }
  return {
    fee_payer: keys[0],
    signers: tx.transaction.message.accountKeys.filter((k) => k.signer).map((k) => k.pubkey),
    transfers,
    deltas,
    top_programs: uniq(tx.transaction.message.instructions.map((i) => i.programId)),
    inner_programs: uniq((tx.meta?.innerInstructions ?? []).flatMap((g) => g.instructions.map((i) => i.programId))),
    program_accounts: Object.fromEntries([...programAccounts].map(([k, v]) => [k, [...v]])),
    memos,
    logs,
    failed: !!tx.meta?.err,
  };
}

/** Accounts handed to a venue (curve/AMM) instruction: pool vaults, protocol fee and creator vaults. */
export function poolAccountsOf(f: TxFacts): Set<string> {
  const out = new Set<string>();
  for (const [p, accts] of Object.entries(f.program_accounts)) if (DEX.has(p)) accts.forEach((a) => out.add(a));
  return out;
}

/** Top-level programs that are neither plumbing nor a public venue/router: the candidates for a terminal's own program. */
export function customProgramsOf(f: TxFacts): string[] {
  return f.top_programs.filter((p) => !(p in STANDARD_PROGRAMS));
}

const inflight = new Map<string, Promise<TxFacts | null>>();

/** One cached jsonParsed getTransaction per signature. Null when the RPC can't produce it (a miss isn't cached). */
export function txFacts(rpc: SolanaRpc, sig: string, cache: KV): Promise<TxFacts | null> {
  const key = `txterm:v2:${sig}`;
  const running = inflight.get(key);
  if (running) return running;
  const p = (async () => {
    const hit = await cache.get<TxFacts>(key);
    if (hit) return hit;
    for (let attempt = 0; attempt < 2; attempt++) {
      const tx = await rpc
        .call<ParsedTx | null>("getTransaction", [sig, { encoding: "jsonParsed", maxSupportedTransactionVersion: 1, commitment: "finalized" }])
        .catch(() => null);
      if (tx?.meta) {
        const f = factsOf(tx);
        await cache.set(key, f);
        return f;
      }
    }
    return null;
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/** Fee-sized System transfers out of the trader (or whoever paid for the tx) to someone else: the skim candidates. */
export function feeTransfersOf(f: TxFacts, trader: string): Array<{ to: string; lamports: number }> {
  const payers = new Set([trader, f.fee_payer, ...f.signers]);
  const pool = poolAccountsOf(f);
  const by = new Map<string, number>();
  for (const t of f.transfers)
    if (payers.has(t.from) && !payers.has(t.to) && !JITO_TIP_ACCOUNTS.has(t.to) && !pool.has(t.to) && !NEVER_RECIPIENT.has(t.to) && !(t.to in STANDARD_PROGRAMS))
      by.set(t.to, (by.get(t.to) ?? 0) + t.lamports);
  return [...by].filter(([, l]) => l >= FEE_MIN_LAMPORTS && l <= FEE_MAX_LAMPORTS).map(([to, lamports]) => ({ to, lamports }));
}

export const FOMO_RELAYER = "AgmLJBMDCqWynYnQiPCuj9ewsNNsBJXyzoUhD9LJzN51";

const STUDY = "terminals-study 2026-10-14: 800 front-run buys, 758 traders, 41 callers";
const VANITY = (prefix: string) => `vanity prefix "${prefix}" (grindable, so not proof of who runs it)`;

/**
 * Fingerprints measured by scripts/terminals-study.ts on front-run buys around the side-wallet hunt's calls.
 * Entries sharing an id are one terminal: the addresses co-occur in the same transactions (union of relayer,
 * proportional fee wallet and top-level program). Order matters only within classify(): relayer, then fee
 * wallet, then program. `name` is set only where the tx or the program's own on-chain metadata says it.
 */
export const TERMINALS: Terminal[] = [
  {
    id: "fomo",
    name: "Fomo",
    kind: "relayer",
    address: FOMO_RELAYER,
    evidence: `Fomo's gas relayer: fee payer of every in-app trade (src/lib/karma/callouts.ts, measured 2026-10-13). ${STUDY}: fee payer of 107 buys by 107 traders, 33 callers.`,
    traders_seen: 107,
  },
  // Unnamed terminal "6Vo3": one top-level swap program (instructions BondingCurveV3 / PumpSwapV3 / PumpSwapJupiter),
  // 40 of its users are gasless (relayer FHpc… pays). No SOL skim seen: it may be a shared router rather than an app.
  {
    id: "term-6Vo3",
    name: null,
    kind: "relayer",
    address: "FHpcNSe6tb2n15bAdq4BkeYWGyZKFD7yLYrH92ng7wCT",
    evidence: `${STUDY}: fee payer (gas relayer) of 41 buys by 40 traders, 24 callers; every one routed through program 6Vo3245e…. No on-chain name.`,
    traders_seen: 40,
  },
  {
    id: "term-6Vo3",
    name: null,
    kind: "program",
    address: "6Vo3245eszAb5wuqEMw8mGdbfRUdKbHhDHP5LcaGuTAB",
    evidence: `${STUDY}: top-level program of 163 buys by 162 traders, 35 callers; no security.txt, no Anchor IDL; no SOL fee transfer seen.`,
    traders_seen: 162,
  },
  // Unnamed terminal "FLASH": own program + a 1.02% skim rotated over (at least) 8 fee wallets.
  { id: "term-FLASH", name: null, kind: "program", address: "FLASHX8DrLbgeR8FcfNV1F5krxYcYMUdBkrP1EPBtxB9", evidence: `${STUDY}: top-level program of 143 buys by 142 traders, 36 callers; every buy pays a 1.02% fee to one of the fee wallets below. ${VANITY("FLASH")}. No security.txt / IDL.`, traders_seen: 142 },
  ...(
    [
      ["3PvqoztjnRxaAiFmLuEfqZkU4GSbjUareks8S2xCZaTa", 23],
      ["ECDrSz47nXihe5kyK4oWEePPsPi9qz6u5d6Fa2sDj3uM", 23],
      ["BfFX9rUm8qTZiZjmeq9BktWVTNuG3YWMc5AvkrCKJike", 18],
      ["EqGzowSp6cKAsMSRyyrFTaBxnZEVeNY81LC18YFy8Cx9", 17],
      ["5vPNE6VFyXmCmzmWotdxmRk57LEWiXxuAfZL3hKbi2LH", 17],
      ["HkJYryz2BNeMQfuuSWDYktWt5fZLV26eK6nqu7EJycoG", 16],
      ["2ApLdwLrGayEmxgpLX9BTR47Q2QprfMg5SpjrLeaK8s7", 14],
      ["3Tu1Y9aNveLFN4WTAwnAwXL6tbUp5MMe3RxyybG4jTAS", 9],
    ] as const
  ).map(([address, n]): Terminal => ({ id: "term-FLASH", name: null, kind: "fee_wallet", address, evidence: `${STUDY}: receives a 1.02% (p25–p75 1.02–1.02%) SOL skim from ${n} distinct traders, always alongside program FLASHX8D….`, traders_seen: n })),
  // Unnamed terminal "GMGN-vanity": two programs (GMgnVFR8… Buy on the curve, GMGNreQc… Swap on AMMs) and a 1.01%
  // skim to rotating fee wallets, also taken on direct PumpSwap buys that skip its programs.
  { id: "term-GMGN", name: null, kind: "program", address: "GMgnVFR8Jb39LoXsEVzb3DvBy3ywCmdmJquHUy1Lrkqb", evidence: `${STUDY}: top-level program (log "Instruction: Buy") of 11 buys by 11 traders, paying the 1.01% fee wallets below. ${VANITY("GMgn")}. No security.txt / IDL.`, traders_seen: 11 },
  { id: "term-GMGN", name: null, kind: "program", address: "GMGNreQcJFufBiCTLDBgKhYEfEe9B454UjpDr5CaSLA1", evidence: `${STUDY}: top-level program (log "Instruction: Swap") of 10 buys by 10 traders, paying the same 1.01% fee wallets. ${VANITY("GMGN")}. No security.txt / IDL.`, traders_seen: 10 },
  ...(
    [
      ["dBhdrmwBkRa66XxBuAK4WZeZnsZ6bHeHCCLXa3a8bTJ", 12],
      ["DXfkEGoo6WFsdL7x6gLZ7r6Hw2S6HrtrAQVPWYx2A1s9", 7],
      ["3t9EKmRiAUcQUYzTZpNojzeGP1KBAVEEbDNmy6wECQpK", 7],
      ["ByRRgnZenY6W2sddo1VJzX9o4sMU4gPDUkcmgrpGBxRy", 6],
      ["6TxjC5wJzuuZgTtnTMipwwULEbMPx5JPW3QwWkdTGnrn", 5],
      ["HeZVpHj9jLwTVtMMbzQRf6mLtFPkWNSg11o68qrbUBa3", 4],
      ["DymeoWc5WLNiQBaoLuxrxDnDRvLgGZ1QGsEoCAM7Jsrx", 4],
    ] as const
  ).map(([address, n]): Terminal => ({ id: "term-GMGN", name: null, kind: "fee_wallet", address, evidence: `${STUDY}: receives a 1.01% SOL skim from ${n} distinct traders; co-occurs with programs GMgnVFR8… / GMGNreQc….`, traders_seen: n })),
  // Unnamed terminal "term9": nonce-validated router + one 1.02% fee wallet.
  { id: "term-term9", name: null, kind: "program", address: "term9YPb9mzAsABaqN71A4xdbxHmpBNZavpBiQKZzN3", evidence: `${STUDY}: top-level program (ValidateNonce, RouteOpen, Route, RouteClose) of 20 buys by 20 traders, 18 callers. ${VANITY("term")}. No security.txt / IDL.`, traders_seen: 20 },
  { id: "term-term9", name: null, kind: "fee_wallet", address: "J5XGHmzrRmnYWbmw45DbYkdZAU2bwERFZ11qCDXPvFB5", evidence: `${STUDY}: receives a 1.02% SOL skim from 19 distinct traders, always with program term9YPb….`, traders_seen: 19 },
  // Small clusters (3–4 traders each): kept because they pair a program with a proportional fee wallet.
  { id: "term-b1oom", name: null, kind: "program", address: "b1oomGGqPKGD6errbyfbVMBuzSC8WtAAYo8MwNafWW1", evidence: `${STUDY}: top-level program of 4 buys by 4 traders, each paying 1.01% to 7HeD6s…. ${VANITY("b1oom")}.`, traders_seen: 4 },
  { id: "term-b1oom", name: null, kind: "fee_wallet", address: "7HeD6sLLqAnKVRuSfc1Ko3BSPMNKWgGTiWLKXJF31vKM", evidence: `${STUDY}: 1.01% SOL skim from 4 distinct traders, with program b1oomGGq….`, traders_seen: 4 },
  { id: "term-troy", name: null, kind: "program", address: "troyXT7Ty3s2rjJe4bqWaroUrS4Fjd8rbHHNHxcACF4", evidence: `${STUDY}: top-level program (FeeTransfer / FeeTransferWithTip) of 4 buys by 4 traders, ~1% fee. ${VANITY("troy")}.`, traders_seen: 4 },
  { id: "term-Maestro", name: null, kind: "program", address: "MaestroAAe9ge5HTc64VbBQZ6fP77pwvrhM8i1XWSAx", evidence: `${STUDY}: top-level program of 3 buys by 3 traders, each paying 1.01% to MaestroUL88…. ${VANITY("Maestro")} on both program and fee wallet.`, traders_seen: 3 },
  { id: "term-Maestro", name: null, kind: "fee_wallet", address: "MaestroUL88UBnZr3wfoN7hqmNWFi3ZYCGqZoJJHE36", evidence: `${STUDY}: 1.01% SOL skim from 3 distinct traders, with program MaestroAAe9….`, traders_seen: 3 },
  { id: "debot", name: "debot_router", kind: "program", address: "G7MVcM9YzGxrmLtmobUgyt8A6WhQ2dgQX3aSJcPejdEp", evidence: `${STUDY}: top-level program of 3 buys by 3 traders (logs commission_rate: 100). Name from its on-chain Anchor IDL: "debot_router".`, traders_seen: 3 },
  // Lone proportional fee wallets: a stable share across unrelated traders, no program or relayer to pair with.
  { id: "term-Af35", name: null, kind: "fee_wallet", address: "Af35pWcCUZkXYpTGpEbakhrhtV1q86LTDF9hNmHiccph", evidence: `${STUDY}: 0.51% (p25–p75 0.50–0.51%) SOL skim from 4 distinct traders, 4 callers; direct venue calls.`, traders_seen: 4 },
  { id: "term-7sHX", name: null, kind: "fee_wallet", address: "7sHXjs1j7sDJGVSMSPjD1b4v3FD6uRSvRWfhRdfv5BiA", evidence: `${STUDY}: 1.01% SOL skim from 4 distinct traders on direct PumpSwap buys (same rate and tip accounts as term-GMGN, but never seen with its programs).`, traders_seen: 4 },
];

const BY_ADDRESS = new Map(TERMINALS.map((t) => [t.address, t]));

/** Which known terminal (if any) placed this transaction. `trader` defaults to the first signer that isn't a relayer. */
export function classify(f: TxFacts, trader?: string): Terminal | null {
  const relayer = BY_ADDRESS.get(f.fee_payer);
  if (relayer?.kind === "relayer") return relayer;
  const who = trader ?? f.signers.find((s) => !BY_ADDRESS.has(s)) ?? f.fee_payer;
  for (const t of feeTransfersOf(f, who)) {
    const hit = BY_ADDRESS.get(t.to);
    if (hit?.kind === "fee_wallet") return hit;
  }
  for (const p of f.top_programs) {
    const hit = BY_ADDRESS.get(p);
    if (hit?.kind === "program") return hit;
  }
  return null;
}

/** The terminal behind one swap, or null (unknown terminal, or the tx couldn't be read). One cached RPC call. */
export async function terminalOf(rpc: SolanaRpc, sig: string, cache: KV, trader?: string): Promise<{ id: string; name: string | null } | null> {
  const f = await txFacts(rpc, sig, cache);
  if (!f) return null;
  const t = classify(f, trader);
  return t ? { id: t.id, name: t.name } : null;
}
