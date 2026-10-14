/**
 * Which trading terminal executes the front-runs? Reads the front-run BUYS the side-wallet hunt already cached
 * (swaptr:* windows around each caller's calls; no pump.fun calls), samples up to SAMPLE of them spread across
 * traders and callers (PER_TRADER cap), reads each tx once (cached jsonParsed getTransaction) and ranks the
 * fingerprints by DISTINCT TRADERS: shared fee payers (relayers), fee-sized SOL transfers to a third party (fee
 * wallets), and non-standard programs. Then it looks for on-chain names (security.txt, Anchor IDL) of the programs.
 *
 *   npm run terminals-study            # SAMPLE=800 PER_TRADER=3
 *   npm run terminals-study -- --offline   # only what's already cached
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { createHash } from "node:crypto";
import { createAddressWithSeed, getProgramDerivedAddress, address as toAddress } from "@solana/kit";
import { FileCache } from "../src/lib/karma/cache";
import { POST_S, PRE_S, frontRunsOf, type CoinTrade } from "../src/lib/karma/side-wallets";
import { SolanaRpc } from "../src/lib/karma/sources/solana";
import { FOMO_RELAYER, STANDARD_PROGRAMS, customProgramsOf, feeTransfersOf, txFacts, type TxFacts } from "../src/lib/karma/sources/terminals";

for (const f of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(f);
  } catch {}
}

const SAMPLE = Number(process.env.SAMPLE ?? 800);
const PER_TRADER = Number(process.env.PER_TRADER ?? 3);
const CONCURRENCY = 4;
const OFFLINE = process.argv.includes("--offline");
const DIR = path.join(process.cwd(), "validation");
const OUT = path.join(process.cwd(), ".cache", "terminals-study.json");

interface Report {
  wallet: string;
  handle: string | null;
  identity?: { x_username?: string | null } | null;
  tokens: Array<{ mint: string; symbol: string | null; status: string; entry_time: number | null }>;
}
interface Sample { caller: string; handle: string; trader: string; mint: string; sig: string; sol: number }

const short = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;
const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

async function main() {
  const cache = new FileCache();
  const rpc = SolanaRpc.fromEnv(cache);

  // 1. Every cached front-run, straight from the cache (a miss is skipped, never fetched).
  const reports = readdirSync(DIR).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(path.join(DIR, f), "utf8")) as Report);
  const all: Sample[] = [];
  let windows = 0;
  for (const r of reports) {
    const handle = r.identity?.x_username ?? r.handle ?? short(r.wallet);
    for (const t of r.tokens) {
      if (t.status !== "scored" || !t.entry_time || t.mint.startsWith("0x")) continue;
      const callAt = t.entry_time;
      const before = await cache.get<CoinTrade[]>(`swaptr:${t.mint}:${callAt - PRE_S}:${callAt}`);
      if (!before) continue;
      const after = await cache.get<CoinTrade[]>(`swaptr:${t.mint}:${callAt + 1}:${callAt + POST_S}`);
      if (!after) continue;
      windows++;
      const trades = [...after, ...before];
      const bySig = new Map(trades.map((x) => [x.sig, x]));
      for (const run of frontRunsOf(trades, r.wallet, t.mint, t.symbol, callAt))
        all.push({ caller: r.wallet, handle, trader: run.wallet, mint: t.mint, sig: run.buy_sig, sol: bySig.get(run.buy_sig)?.sol ?? run.sol_in });
    }
  }
  const tradersAll = new Set(all.map((s) => s.trader));
  console.log(`${windows} call windows cached, ${all.length} front-runs by ${tradersAll.size} traders`);

  // 2. Sample: round-robin over callers, at most PER_TRADER buys per trader, so no single bot or caller dominates.
  const byCaller = new Map<string, Sample[]>();
  for (const s of all) byCaller.set(s.caller, [...(byCaller.get(s.caller) ?? []), s]);
  // Deterministic shuffle (by signature hash) so a rerun samples the same, already cached, transactions.
  const h = (x: string) => createHash("sha1").update(x).digest("hex");
  for (const list of byCaller.values()) list.sort((a, b) => (h(a.sig) < h(b.sig) ? -1 : 1));
  const perTrader = new Map<string, number>();
  const sample: Sample[] = [];
  const seenSig = new Set<string>();
  for (let progressed = true; progressed && sample.length < SAMPLE; ) {
    progressed = false;
    for (const list of byCaller.values()) {
      while (list.length) {
        const s = list.shift()!;
        if ((perTrader.get(s.trader) ?? 0) >= PER_TRADER || seenSig.has(s.sig)) continue;
        perTrader.set(s.trader, (perTrader.get(s.trader) ?? 0) + 1);
        seenSig.add(s.sig);
        sample.push(s);
        progressed = true;
        break;
      }
      if (sample.length >= SAMPLE) break;
    }
  }
  if (process.env.DUMP_SAMPLE) writeFileSync(process.env.DUMP_SAMPLE, JSON.stringify(sample));
  console.log(`sample: ${sample.length} buys, ${perTrader.size} traders, ${new Set(sample.map((s) => s.caller)).size} callers`);

  // 3. One cached getTransaction per buy.
  const facts = new Map<string, TxFacts>();
  let done = 0;
  const queue = [...sample];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let s = queue.shift(); s; s = queue.shift()) {
        const f = OFFLINE ? await cache.get<TxFacts>(`txterm:v2:${s.sig}`) : await txFacts(rpc, s.sig, cache).catch(() => null);
        if (f) facts.set(s.sig, f);
        if (++done % 50 === 0) console.log(`  read ${done}/${sample.length} (${facts.size} ok)`);
      }
    }),
  );
  const read = sample.filter((s) => facts.has(s.sig) && !facts.get(s.sig)!.failed);
  console.log(`read ${read.length}/${sample.length} txs (failed or unreadable: ${sample.length - read.length})`);

  // 4. Fingerprints, counted by distinct traders (never by tx count: one busy bot is one user).
  type Agg = { traders: Set<string>; callers: Set<string>; txs: number; shares: number[]; lamports: number[]; memos: Set<string>; logs: Set<string> };
  const bump = (m: Map<string, Agg>, k: string, s: Sample, f: TxFacts, lamports?: number) => {
    const a = m.get(k) ?? { traders: new Set(), callers: new Set(), txs: 0, shares: [], lamports: [], memos: new Set(), logs: new Set() };
    a.traders.add(s.trader);
    a.callers.add(s.caller);
    a.txs++;
    if (lamports !== undefined) {
      a.lamports.push(lamports);
      if (s.sol > 0) a.shares.push(lamports / 1e9 / s.sol);
    }
    f.memos.forEach((x) => a.memos.size < 3 && a.memos.add(x));
    f.logs.forEach((x) => a.logs.size < 6 && a.logs.add(x));
    m.set(k, a);
  };
  const payers = new Map<string, Agg>();
  const recipients = new Map<string, Agg>();
  const topCustom = new Map<string, Agg>();
  const innerCustom = new Map<string, Agg>();
  const standard = new Map<string, Agg>();
  let selfPaid = 0;
  for (const s of read) {
    const f = facts.get(s.sig)!;
    if (f.fee_payer !== s.trader) bump(payers, f.fee_payer, s, f);
    else selfPaid++;
    for (const t of feeTransfersOf(f, s.trader)) bump(recipients, t.to, s, f, t.lamports);
    for (const p of f.top_programs) bump(p in STANDARD_PROGRAMS ? standard : topCustom, p, s, f);
    for (const p of f.inner_programs) if (!(p in STANDARD_PROGRAMS) && !f.top_programs.includes(p)) bump(innerCustom, p, s, f);
  }
  const quant = (xs: number[], q: number) => {
    const s = [...xs].sort((a, b) => a - b);
    return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : NaN;
  };
  const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
  /** A skim is proportional to the trade (stable share); a tip/landing fee is a fixed amount (share swings with size). */
  const proportional = (a: Agg) => a.shares.length >= 2 && quant(a.shares, 0.75) / quant(a.shares, 0.25) <= 1.15 && new Set(a.lamports).size > 1 && median(a.shares) >= 0.002 && median(a.shares) <= 0.02;
  const table = (title: string, m: Map<string, Agg>, min: number, withFee = false) => {
    const rows = [...m].filter(([, a]) => a.traders.size >= min).sort((a, b) => b[1].traders.size - a[1].traders.size || b[1].txs - a[1].txs);
    console.log(`\n== ${title} (${rows.length} with ≥${min} distinct traders) ==`);
    for (const [k, a] of rows.slice(0, 40)) {
      const fee = withFee ? `  fee median ${(median(a.lamports) / 1e9).toFixed(4)} SOL, share ${pct(median(a.shares))} (p25 ${pct(quant(a.shares, 0.25))}, p75 ${pct(quant(a.shares, 0.75))}) ${proportional(a) ? "PROPORTIONAL" : "fixed/mixed"}` : "";
      console.log(`  ${k}${STANDARD_PROGRAMS[k] ? ` [${STANDARD_PROGRAMS[k]}]` : ""}  traders ${a.traders.size}  txs ${a.txs}  callers ${a.callers.size}${fee}`);
      if (!withFee && a.logs.size) console.log(`      logs: ${[...a.logs].slice(0, 3).join(" | ")}`);
    }
    return rows;
  };
  console.log(`\nfee payer = trader in ${selfPaid}/${read.length} txs`);
  table("Fee payers other than the trader", payers, 2);
  table("Fee-sized SOL recipients", recipients, 2, true);
  const topRows = table("Non-standard TOP-LEVEL programs", topCustom, 2);
  table("Non-standard inner-only programs (venues a router called)", innerCustom, 3);
  table("Standard programs (top-level)", standard, 1);

  // 5. On-chain names for the custom programs: security.txt in the program binary, else an Anchor IDL account.
  const names = new Map<string, string>();
  if (!OFFLINE) console.log(`\n== On-chain names ==`);
  if (!OFFLINE)
    for (const [p] of topRows.slice(0, 30)) {
      const n = await onchainName(rpc, p, cache).catch((e) => `error: ${(e as Error).message}`);
      if (n) names.set(p, n);
      console.log(`  ${p}: ${n ?? "-"}`);
    }

  // 6. Terminals = connected components of {shared relayer, proportional fee wallet, custom top-level program}
  //    that co-occur in one transaction. Each node needs MIN_T distinct traders on its own (fee wallets rotate, so
  //    a fee wallet with 2 traders still joins when it co-occurs with a node that qualifies).
  const MIN_T = 3;
  const relayerSet = new Set([...payers].filter(([, a]) => a.traders.size >= MIN_T).map(([k]) => k).concat(FOMO_RELAYER));
  const feeSet = new Set([...recipients].filter(([, a]) => a.traders.size >= 2 && proportional(a)).map(([k]) => k));
  const progSet = new Set([...topCustom].filter(([, a]) => a.traders.size >= MIN_T).map(([k]) => k));
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    const p = parent.get(x) ?? x;
    if (p === x) return x;
    const r = find(p);
    parent.set(x, r);
    return r;
  };
  const union = (a: string, b: string) => parent.set(find(a), find(b));
  const nodesOf = (s: Sample): Array<{ kind: "relayer" | "fee_wallet" | "program"; address: string }> => {
    const f = facts.get(s.sig)!;
    return [
      ...(relayerSet.has(f.fee_payer) ? [{ kind: "relayer" as const, address: f.fee_payer }] : []),
      ...feeTransfersOf(f, s.trader).filter((t) => feeSet.has(t.to)).map((t) => ({ kind: "fee_wallet" as const, address: t.to })),
      ...customProgramsOf(f).filter((p) => progSet.has(p)).map((p) => ({ kind: "program" as const, address: p })),
    ];
  };
  for (const s of read) {
    const ns = nodesOf(s);
    for (const n of ns.slice(1)) union(ns[0].address, n.address);
  }
  const comps = new Map<string, { nodes: Map<string, { kind: string; traders: Set<string>; txs: number; shares: number[] }>; traders: Set<string>; txs: number; callers: Map<string, Set<string>> }>();
  const compOf = new Map<string, string>();
  for (const s of read) {
    const ns = nodesOf(s);
    if (!ns.length) continue;
    const root = find(ns[0].address);
    compOf.set(s.sig, root);
    const c = comps.get(root) ?? { nodes: new Map(), traders: new Set(), txs: 0, callers: new Map() };
    c.traders.add(s.trader);
    c.txs++;
    c.callers.set(s.handle, (c.callers.get(s.handle) ?? new Set()).add(s.trader));
    const fees = new Map(feeTransfersOf(facts.get(s.sig)!, s.trader).map((t) => [t.to, t.lamports]));
    for (const n of ns) {
      const e = c.nodes.get(n.address) ?? { kind: n.kind, traders: new Set(), txs: 0, shares: [] };
      e.traders.add(s.trader);
      e.txs++;
      if (n.kind === "fee_wallet" && s.sol > 0) e.shares.push(fees.get(n.address)! / 1e9 / s.sol);
      c.nodes.set(n.address, e);
    }
    comps.set(root, c);
  }
  const ranked = [...comps.values()].sort((a, b) => b.traders.size - a.traders.size);
  console.log(`\n== Terminals (clusters), by distinct traders ==`);
  ranked.forEach((c, i) => {
    const allShares = [...c.nodes.values()].flatMap((n) => n.shares);
    console.log(`  #${i + 1}  traders ${c.traders.size}  txs ${c.txs}  callers ${c.callers.size}${allShares.length ? `  fee share median ${pct(median(allShares))}` : ""}`);
    for (const [addr, n] of [...c.nodes].sort((a, b) => b[1].traders.size - a[1].traders.size))
      console.log(`      ${n.kind.padEnd(10)} ${addr}  traders ${n.traders.size}  txs ${n.txs}${n.shares.length ? `  share ${pct(median(n.shares))}` : ""}${names.get(addr) ? `  [${names.get(addr)}]` : ""}`);
  });
  const classified = compOf.size;
  console.log(`\nclassified ${classified}/${read.length} front-run buys (${((classified / read.length) * 100).toFixed(0)}%) into ${ranked.length} terminals`);
  const cid = new Map(ranked.map((c, i) => [c, `#${i + 1}`]));
  const idOf = (sig: string) => {
    const root = compOf.get(sig);
    return root ? cid.get(comps.get(root)!)! : "unclassified";
  };

  // 7. Per caller: does one terminal dominate that caller's front-runners? (callers with 8+ sampled buys)
  console.log(`\n== Per-caller concentration (8+ sampled front-run buys; share of the caller's distinct front-runners) ==`);
  const perCaller = new Map<string, Sample[]>();
  for (const s of read) perCaller.set(s.caller, [...(perCaller.get(s.caller) ?? []), s]);
  const callerRows = [...perCaller].filter(([, xs]) => xs.length >= 8).map(([c, xs]) => {
    const counts = new Map<string, Set<string>>();
    for (const s of xs) counts.set(idOf(s.sig), (counts.get(idOf(s.sig)) ?? new Set()).add(s.trader));
    const traders = new Set(xs.map((x) => x.trader)).size;
    const top = [...counts].sort((a, b) => b[1].size - a[1].size).map(([k, v]) => ({ k, traders: v.size, share: v.size / traders }));
    return { caller: c, handle: xs[0].handle, buys: xs.length, traders, top };
  });
  for (const r of callerRows.sort((a, b) => (b.top.find((t) => t.k !== "unclassified")?.share ?? 0) - (a.top.find((t) => t.k !== "unclassified")?.share ?? 0)))
    console.log(`  @${r.handle} (${r.traders} traders): ${r.top.slice(0, 4).map((t) => `${t.k} ${(t.share * 100).toFixed(0)}%`).join(", ")}`);

  const dump = (m: Map<string, Agg>) =>
    [...m].map(([k, a]) => ({ address: k, traders: a.traders.size, txs: a.txs, callers: a.callers.size, fee_median_sol: median(a.lamports) / 1e9 || null, share_median: median(a.shares) || null, proportional: a.shares.length ? proportional(a) : null, memos: [...a.memos], logs: [...a.logs] })).sort((a, b) => b.traders - a.traders);
  const terminals = ranked.map((c, i) => ({ id: `#${i + 1}`, traders: c.traders.size, txs: c.txs, callers: c.callers.size, nodes: [...c.nodes].map(([address, n]) => ({ address, kind: n.kind, traders: n.traders.size, txs: n.txs, share_median: n.shares.length ? median(n.shares) : null, name: names.get(address) ?? null })) }));
  writeFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), windows, frontruns: all.length, sample: sample.length, read: read.length, classified, terminals, payers: dump(payers), recipients: dump(recipients), top_programs: dump(topCustom), inner_programs: dump(innerCustom), names: Object.fromEntries(names), callers: callerRows }, null, 1));
  console.log(`\nwrote ${OUT}`);
}

/** A program's self-declared name: the security.txt block embedded in its binary, else its Anchor IDL's name. */
async function onchainName(rpc: SolanaRpc, program: string, cache: FileCache): Promise<string | null> {
  const key = `progname:v1:${program}`;
  const hit = await cache.get<{ v: string | null }>(key);
  if (hit) return hit.v;
  let found: string | null = null;
  const acct = await rpc.call<{ value: { owner: string; data: unknown } | null }>("getAccountInfo", [program, { encoding: "jsonParsed" }]);
  const pd = (acct.value?.data as { parsed?: { info?: { programData?: string } } } | undefined)?.parsed?.info?.programData;
  if (pd) {
    const bin = await rpc.call<{ value: { data: [string, string] } | null }>("getAccountInfo", [pd, { encoding: "base64" }]);
    const buf = bin.value ? Buffer.from(bin.value.data[0], "base64") : null;
    const txt = buf?.toString("latin1") ?? "";
    const i = txt.indexOf("=======BEGIN SECURITY.TXT V1=======");
    if (i >= 0) {
      const block = txt.slice(i + 36, txt.indexOf("=======END SECURITY.TXT V1=======", i));
      const parts = block.split("\0");
      const fields: Record<string, string> = {};
      for (let k = 0; k + 1 < parts.length; k += 2) fields[parts[k]] = parts[k + 1];
      found = `security.txt: name=${fields.name ?? "?"} project_url=${fields.project_url ?? "?"} contacts=${fields.contacts ?? "?"}`;
    }
  }
  if (!found) {
    const [base] = await getProgramDerivedAddress({ programAddress: toAddress(program), seeds: [] });
    const idl = await createAddressWithSeed({ baseAddress: base, programAddress: toAddress(program), seed: "anchor:idl" });
    const a = await rpc.call<{ value: { data: [string, string] } | null }>("getAccountInfo", [idl, { encoding: "base64" }]);
    if (a.value) {
      const buf = Buffer.from(a.value.data[0], "base64");
      const len = buf.readUInt32LE(8 + 32);
      try {
        const j = JSON.parse(inflateSync(buf.subarray(44, 44 + len)).toString("utf8")) as { name?: string; metadata?: { name?: string; repository?: string } };
        found = `anchor idl: name=${j.metadata?.name ?? j.name ?? "?"}${j.metadata?.repository ? ` repo=${j.metadata.repository}` : ""}`;
      } catch {
        found = "anchor idl: unreadable";
      }
    }
  }
  await cache.set(key, { v: found });
  return found;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
