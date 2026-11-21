/**
 * DacityCoin (DKYc…pump, 15 Oct 2026) graduated in about four minutes on a TTWO quote.
 * A one-page signature read never reaches the pump.fun Create, and the PumpSwap buy Karma stored
 * is not a create. These fixtures are the raw RPC responses for that coin.
 */

import { readFileSync } from "fs";
import { join } from "path";
import { findPumpCreate, isPumpFunCreate, isPumpSwapTx } from "../src/lib/karma/sources/creation";
import { finish, quoteFundingInCreate, type LaunchCheck } from "../src/lib/karma/sources/launch-check";
import type { SolanaRpc } from "../src/lib/karma/sources/solana";

const DIR = join(import.meta.dirname, "../src/lib/karma/sources/fixtures/dacity");
const load = (name: string) => JSON.parse(readFileSync(join(DIR, name), "utf8"));

const MINT = "DKYcjobF7HPtL9RyQBRdeRQ2iWvizpfbgWwPWNXdpump";
const DEV = "FBQo4ytjGJ1cpDZ9igzFHFY7rd1xZ5Qdz35Ad2RSYZU9";
const CREATE_SIG = "4zAdxocMnC99Z2SKLjYJHVqo9U22efbCVZ28YK2zV2zyXeBYxe9vr5kRgBFKZX6oN5Zp4qV96aqimqK9y7VFjgEk";
const TTWO = "TTWofwAge91oFhZs7kpQdyrVRkmevgM88xijGvQFbKo";

let pass = 0;
const failures: string[] = [];
function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(`${name}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`);
    console.log(`  ✗ ${name}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`);
  }
}
function section(s: string) {
  console.log(`\n${s}`);
}

interface Sig {
  signature: string;
  slot: number;
  transactionIndex: number;
  blockTime: number | null;
  err: unknown;
}
interface Bal {
  owner?: string;
  mint: string;
  uiTokenAmount: { amount: string; uiAmount: number | null; uiAmountString?: string };
}

const sigs = load("bc_sigs.json") as Sig[];
const createTx = load("create_real.json") as {
  slot: number;
  blockTime: number;
  transaction: { message: { accountKeys: { pubkey: string; signer?: boolean }[] }; signatures: string[] };
  meta: { logMessages?: string[]; postTokenBalances: Bal[] };
};
const migrationTx = load("create_tx.json") as {
  slot: number;
  blockTime: number;
  meta: { logMessages?: string[] };
  transaction: { message: { accountKeys: { pubkey: string }[] } };
};
const early = load("early_wallets.json") as Record<"dev" | "b1" | "b2" | "b3", [number, number, Record<string, number>, string][]>;

const chrono = [...sigs].sort((a, b) => a.slot - b.slot || a.transactionIndex - b.transactionIndex);
const newestFirst = [...chrono].reverse();

function rpcFor(list: Sig[]) {
  const seen = { pages: 0, txs: [] as string[] };
  const rpc = {
    async getSignatures(_address: string, before?: string, limit = 1000) {
      seen.pages++;
      let start = 0;
      if (before) {
        const i = list.findIndex((s) => s.signature === before);
        if (i < 0) return [];
        start = i + 1;
      }
      return list.slice(start, start + limit).map((s) => ({ signature: s.signature, blockTime: s.blockTime, err: s.err }));
    },
    async call(method: string, params: unknown[]) {
      if (method !== "getTransaction") return null;
      const sig = (params as [string])[0];
      seen.txs.push(sig);
      if (sig === CREATE_SIG) return createTx;
      // Any other signature on the curve is a later buy, not a create.
      return {
        slot: 0,
        blockTime: 0,
        meta: { err: null, logMessages: ["Program log: Instruction: BuyExactQuoteInV2"] },
        transaction: { signatures: [sig], message: { accountKeys: [{ pubkey: MINT }], instructions: [] } },
      };
    },
  };
  return { rpc: rpc as Pick<SolanaRpc, "getSignatures" | "call">, seen };
}

/** Seconds from the wallet's first trade until its balance of the coin is flat. */
function flatAfter(rows: [number, number, Record<string, number>, string][]): number | null {
  let bal = 0;
  const t0 = rows[0]?.[0] ?? 0;
  for (const r of rows) {
    bal += r[1];
    if (bal < 1) return r[0] - t0;
  }
  return null;
}

section("Pump create vs PumpSwap migration");
check("fixture create is signed by the dev", createTx.transaction.message.accountKeys[0].pubkey, DEV);
check("fixture create signature", createTx.transaction.signatures[0], CREATE_SIG);
check("fixture create slot", createTx.slot, 457252706);
check("real create has the pump Create instruction", isPumpFunCreate(createTx), true);
check("migration swap is not a create", isPumpFunCreate(migrationTx), false);
check("migration swap is PumpSwap", isPumpSwapTx(migrationTx as never), true);
check("real create is not a PumpSwap tx", isPumpSwapTx(createTx as never), false);
check("older pump Create log still counts", isPumpFunCreate({ meta: { logMessages: ["Program log: Instruction: Create"] } }), true);
check("a quote buy log is not a create", isPumpFunCreate({ meta: { logMessages: ["Program log: Instruction: BuyExactQuoteInV2"] } }), false);
check("migration fee payer", migrationTx.transaction.message.accountKeys[0].pubkey, "AgmLJBMDCqWynYnQiPCuj9ewsNNsBJXyzoUhD9LJzN51");
check("migration slot", migrationTx.slot, 457253924);

async function main() {
  section("Paging the bonding curve reaches the create");
  check("newest page of 1000 does not contain the create", newestFirst.slice(0, 1000).some((s) => s.signature === CREATE_SIG), false);
  check("oldest signature on the curve is the create", chrono[0].signature, CREATE_SIG);

  {
    const { rpc, seen } = rpcFor(newestFirst);
    const found = await findPumpCreate(rpc, MINT);
    check("full history pages past the first 1000", seen.pages >= 2, true);
    check("create signature", found?.signature, CREATE_SIG);
    check("create signer is the dev", found?.tx.transaction.message.accountKeys[0].pubkey, DEV);
    check("create slot", found?.tx.slot, 457252706);
    check("create time", found?.tx.blockTime, 1792070567);
    check("did not stop on a later buy", seen.txs[0], CREATE_SIG);
  }

  {
    // A curve whose whole history fits one page (the usual launch) still resolves to the create.
    const short = newestFirst.slice(-40);
    const { rpc, seen } = rpcFor(short);
    const found = await findPumpCreate(rpc, MINT);
    check("short history is one page", seen.pages, 1);
    check("short history still finds the create", found?.signature, CREATE_SIG);
  }

  {
    // Newest-first puts the higher transaction index first. If that buy is what a reader treats as
    // the oldest, it is not the create; the walk has to keep going until the Create instruction.
    const buy = chrono.find((s) => s.signature !== CREATE_SIG && !s.err);
    const create = chrono[0];
    if (!buy) throw new Error("fixture has no second signature");
    const { rpc, seen } = rpcFor([create, buy]);
    const found = await findPumpCreate(rpc, MINT);
    check("same-slot buy inspected before the create is not the launch", seen.txs[0], buy.signature);
    check("walk continues to the Create", found?.signature, CREATE_SIG);
  }

  section("Quote funding inside the create");
  const fundedRaw = (createTx.meta.postTokenBalances ?? []).filter((b) => b.mint === TTWO && b.uiTokenAmount.amount === "496417").map((b) => b.owner);
  check("three wallets received 0.496417 TTWO", fundedRaw.length, 3);
  const funding = quoteFundingInCreate(createTx as never, DEV, MINT);
  const bundled = funding.filter((f) => f.mint === TTWO && f.amount.toFixed(6) === "0.496417").map((f) => f.to);
  check("parser finds those three wallets", bundled.slice().sort(), fundedRaw.slice().sort());
  check("the launched mint is not treated as funding", funding.some((f) => f.mint === MINT), false);
  check("the dev is not a funding recipient", funding.some((f) => f.to === DEV), false);

  section("Creation-block buyers and the funding flag");
  const supply = 1e9;
  const devUi = createTx.meta.postTokenBalances.find((b) => b.owner === DEV && b.mint === MINT)?.uiTokenAmount.uiAmount ?? 0;
  const devPct = (devUi / supply) * 100;
  const otherUi = (["b1", "b2", "b3"] as const).map((k) => early[k][0][1]);
  const othersPct = (otherUi.reduce((a, n) => a + n, 0) / supply) * 100;
  const devFlat = flatAfter(early.dev);
  check("dev bought about 7.2%", devPct.toFixed(1), "7.2");
  check("three buyers total about 7.7%", othersPct.toFixed(1), "7.7");
  check("dev was flat 9s later", devFlat, 9);
  check("block share stays under 20%", devPct + othersPct >= 20, false);
  check("two buyers share one signature", early.b2[0][3] === early.b3[0][3] && early.b2[0][3] !== early.b1[0][3], true);
  for (const k of ["b1", "b2", "b3"] as const) {
    const flat = flatAfter(early[k]);
    check(`${k} still held after 2 minutes`, flat === null || flat > 120, true);
  }

  const buyers = bundled;
  const base: Omit<LaunchCheck, "score" | "lines"> = {
    version: "launch-v3",
    mint: MINT,
    checked_at: 1792070567 + 600,
    creation: {
      signature: CREATE_SIG,
      slot: createTx.slot,
      block_time: createTx.blockTime,
      fee_payer: DEV,
      third_party_sol: [],
      quote_funding: funding.filter((f) => buyers.includes(f.to)),
    },
    launchpad: "pump.fun",
    creation_kind: "launch",
    slot_buyers: [
      { wallet: DEV, pct: devPct, is_dev: true, exited_in_s: devFlat, traced: true, paid_jito_tip: false },
      ...buyers.map((w) => ({ wallet: w, pct: 0, is_dev: false, exited_in_s: null, traced: true, paid_jito_tip: false })),
    ],
    others_pct: othersPct,
    dev_pct: devPct,
    next_slots: null,
    cosigned: [],
    jito_tips: 0,
    fast_exits: 0,
    metadata: { uri_host: null, image_host: null, twitter: null, website: null, telegram: null, fingerprint: null, symbol: "TTWO" },
    not_evaluated: [],
  };
  const scored = finish(base, buyers);
  const fired = scored.score.rows.filter((r) => r.fired).map((r) => r.label);
  check("other wallets bought", fired.includes("Other wallets bought in the creation slot"), true);
  check("create funded those buyers", fired.includes("The create transaction funded those buyers"), true);
  check("dev did not co-sign a buyer tx in these fixtures", fired.includes("A creation-slot transaction co-signed by the dev and a buyer"), false);
  check("block share under 20% does not fire", fired.includes("Dev + creation-slot buyers held ≥ 20% at the end of the slot"), false);
  check("score", [scored.score.points, scored.score.band], [40, "some launch signals"]);
  check("dev line names 7.2% sold within 9s", scored.lines.some((l) => l.includes("7.2%") && l.includes("within 9s")), true);
  check("buyer line names 7.7%", scored.lines.some((l) => l.includes("3 wallets") && l.includes("7.7%")), true);
  check(
    "funding line names the ticker and the buyers, without a 6-decimal amount",
    scored.lines.some((l) => l.includes("$TTWO") && l.includes("3 wallets") && l.includes("same block") && !/\d\.\d{6}/.test(l)),
    true,
  );
  check(
    "rounded transfer amount stays in the score detail",
    (scored.detail_lines ?? []).some((l) => l.includes("0.4964") && buyers.every((w) => l.includes(`${w.slice(0, 4)}…${w.slice(-4)}`)) && !/\d\.\d{6}/.test(l)),
    true,
  );

  section("Result");
  if (failures.length) {
    console.log(`\n${failures.length} failed, ${pass} passed`);
    process.exit(1);
  }
  console.log(`\n${pass} passed`);
}

main();
