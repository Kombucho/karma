/**
 * Find callers' side wallets across the graded corpus (see src/lib/karma/side-wallets.ts for the method).
 *
 *   npm run side-wallets                       # → seed/side_wallets.json + wallet memory
 *   SIDE_CALLERS=40 SIDE_CALLS=20 npm run side-wallets
 *   npm run side-wallets -- <caller wallet>    # one caller (deep: every call on file)
 *   npm run side-wallets -- --deepen           # every caller with a "seen" wallet on file, all calls each
 *   SIDE_ROTATE=1 SIDE_CALLERS=4 npm run side-wallets   # the daily job: today's slice of a 100-caller priority pool
 *
 * Callers are taken biggest audience first (reach is where a side wallet does the most damage). Every front-run
 * and every proven link is written to wallet memory with its transaction, so the proof page links to Solscan.
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { FileCache } from "../src/lib/karma/cache";
import { SolanaRpc } from "../src/lib/karma/sources/solana";
import { POST_S, PRE_S, candidatesFor, crewsOf, focusOn, frontRunsOf, isBot, proveLink, tierOf, tradesAroundCall, type FrontRun, type SideWalletCandidate } from "../src/lib/karma/side-wallets";
import { listSightings, recordSightings } from "../src/lib/karma/wallet-memory";
import { trackPlatforms } from "../src/lib/karma/platform-memory";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const DIR = path.join(process.cwd(), "validation");
const OUT = path.join(process.cwd(), "seed", "side_wallets.json");
const MAX_CALLERS = Number(process.env.SIDE_CALLERS ?? 40);
// A pattern needs 10+ of the caller's calls over 2+ weeks, so read every call on file (up to pump.fun's 30 + kept history).
const MAX_CALLS = Number(process.env.SIDE_CALLS ?? 30);
const PROVE_TOP = 5;
/** SOL sold into the calls, in total: dust doesn't hurt anyone. */
const MIN_SOL_OUT = 1;
/** Share of the wallet's recent coins that are this caller's calls. */
const MIN_FOCUS = 0.2;

interface Report {
  wallet: string;
  handle: string | null;
  identity?: { x_username?: string | null; followers?: number | null } | null;
  trust?: { grade: string } | null;
  tokens: Array<{ mint: string; symbol: string | null; status: string; entry_time: number | null }>;
}

async function main() {
  const one = process.argv.slice(2).find((a) => !a.startsWith("-"));
  // --deepen: re-read only callers whose earlier run left a "seen" wallet, at every call on file. The pattern bar
  // (10+ calls over 2+ weeks) can't be reached from a 10-call read, and re-reading everyone deep costs 3×.
  const deepen = process.argv.includes("--deepen")
    ? new Set(
        (() => {
          try {
            return (JSON.parse(readFileSync(OUT, "utf8")).callers as Array<{ caller: string; candidates: unknown[] }>).filter((c) => c.candidates.length).map((c) => c.caller);
          } catch {
            return [];
          }
        })(),
      )
    : null;
  const cache = new FileCache();
  const rpc = SolanaRpc.fromEnv(cache);
  const slot = await rpc.call<number>("getSlot", [{ commitment: "confirmed" }]);
  const anchor = { slot, at: Math.floor(Date.now() / 1000) };

  // Half the run on the biggest audiences (most people hurt), half on the worst grades (most likely to have one).
  const graded: Report[] = readdirSync(DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(path.join(DIR, f), "utf8")) as Report)
    .filter((r) => (one ? r.wallet === one : deepen ? deepen.has(r.wallet) : !!r.trust))
    .sort((a, b) => (b.identity?.followers ?? 0) - (a.identity?.followers ?? 0));
  const worst = graded.filter((r) => r.trust?.grade === "D" || r.trust?.grade === "F").slice(0, Math.ceil(MAX_CALLERS / 2));
  // SIDE_ROTATE=1 (the daily job): a priority pool (worst grades, then biggest audiences) read a different slice each
  // day, so a small daily run covers the whole pool over a week or two instead of re-reading the same callers.
  const rotate = process.env.SIDE_ROTATE === "1";
  const pool = [...new Map([...graded.filter((r) => r.trust?.grade === "D" || r.trust?.grade === "F"), ...graded].map((r) => [r.wallet, r])).values()].slice(0, Number(process.env.SIDE_POOL ?? 100));
  const day = Math.floor(Date.now() / 86_400_000);
  const slice = rotate ? Array.from({ length: Math.min(MAX_CALLERS, pool.length) }, (_, i) => pool[(day * MAX_CALLERS + i) % pool.length]) : [];
  const reports = one ? graded.slice(0, 1) : deepen ? graded : rotate ? slice : [...new Map([...worst, ...graded].map((r) => [r.wallet, r])).values()].slice(0, MAX_CALLERS);

  const runsBy = new Map<string, { report: Report; runs: FrontRun[]; read: number }>();
  for (const [i, r] of reports.entries()) {
    const calls = r.tokens
      .filter((t) => t.status === "scored" && t.entry_time && !t.mint.startsWith("0x"))
      .sort((a, b) => (b.entry_time ?? 0) - (a.entry_time ?? 0))
      .slice(0, MAX_CALLS);
    const runs: FrontRun[] = [];
    let read = 0;
    for (const c of calls) {
      const trades = await tradesAroundCall(c.mint, c.entry_time!, anchor, cache);
      if (!trades) continue;
      read++;
      runs.push(...frontRunsOf(trades, r.wallet, c.mint, c.symbol, c.entry_time!));
    }
    runsBy.set(r.wallet, { report: r, runs, read });
    console.log(`  [${i + 1}/${reports.length}] @${r.identity?.x_username ?? r.handle ?? r.wallet.slice(0, 6)}: ${read}/${calls.length} calls read, ${new Set(runs.map((x) => x.wallet)).size} wallets front-ran at least one`);
  }

  // A wallet that front-runs many different callers is a generic bot, not anyone's side wallet. Memory remembers
  // every caller a wallet was seen front-running in earlier runs, so a one-caller deep read keeps this filter.
  const callersHit = new Map<string, Set<string>>();
  for (const [w, list] of await listSightings()) {
    for (const x of list) if (x.kind === "front_run" && x.with) callersHit.set(w, (callersHit.get(w) ?? new Set()).add(x.with));
  }
  for (const [caller, { runs }] of runsBy) for (const r of runs) callersHit.set(r.wallet, (callersHit.get(r.wallet) ?? new Set()).add(caller));

  const results: Array<{ caller: string; handle: string | null; followers: number | null; grade: string | null; calls_read: number; candidates: SideWalletCandidate[]; crews: string[][] }> = [];
  const sightings: Parameters<typeof recordSightings>[0] = [];
  for (const [caller, { report, runs, read }] of runsBy) {
    const elsewhere = new Map([...callersHit].map(([w, s]) => [w, [...s].filter((c) => c !== caller).length]));
    // Past the pattern: not a bot (1,000 txs a day), sold real size into the calls, and focused on this caller.
    const callMints = new Set(report.tokens.map((t) => t.mint));
    const cands = [];
    for (const c of candidatesFor(caller, runs, read, elsewhere)) {
      if (c.sol_out < MIN_SOL_OUT) continue;
      if (await isBot(rpc, c.wallet)) continue;
      const focus = await focusOn(c.wallet, callMints);
      if (focus !== null && focus < MIN_FOCUS) continue;
      cands.push({ ...c, focus });
    }
    for (const c of cands.slice(0, PROVE_TOP)) c.proof = await proveLink(rpc, c.wallet, caller, cache);
    for (const c of cands) c.tier = tierOf(c);
    const crews = crewsOf(cands.filter((c) => c.tier !== "seen"));
    for (const c of cands) {
      for (const run of c.runs) {
        sightings.push({ wallet: c.wallet, s: { kind: "front_run", mint: run.mint, symbol: run.symbol, at: run.call_at, with: caller, sol: run.sol_out, sig: run.sell_sig } });
      }
      // Named only past the pattern bar: "side wallet of @caller" is a claim, "seen" is a note in memory.
      if (c.tier !== "seen") sightings.push({ wallet: c.wallet, s: { kind: "side_wallet", mint: c.runs[0].mint, at: c.runs[0].call_at, with: caller, sig: c.proof.sig } });
    }
    if (cands.length) {
      console.log(`\n  @${report.identity?.x_username ?? report.handle ?? caller.slice(0, 6)} (${report.trust?.grade ?? "–"}): ${cands.length} candidate side wallet${cands.length === 1 ? "" : "s"}`);
      for (const c of cands.slice(0, 5)) console.log(`    ${c.wallet}  ${c.hits}/${c.of} calls  ${c.sol_out.toFixed(1)} SOL out  ${c.tier}${c.proof.kind ? ` (${c.proof.kind})` : ""}`);
      for (const g of crews) console.log(`    crew of ${g.length}: ${g.map((w) => w.slice(0, 6)).join(", ")}`);
    }
    results.push({ caller, handle: report.identity?.x_username ?? report.handle, followers: report.identity?.followers ?? null, grade: report.trust?.grade ?? null, calls_read: read, candidates: cands, crews });
  }

  // SIDE_DRY=1: score what's cached and print, write nothing (a peek while a long run is still going).
  if (process.env.SIDE_DRY) {
    console.log(`\n  dry run: ${results.length} callers, ${results.flatMap((r) => r.candidates).length} candidates`);
    return;
  }
  const written = await recordSightings(sightings);
  // Platform memory: what each front-runner bought through.
  await trackPlatforms(
    rpc,
    cache,
    results.flatMap((r) => r.candidates.flatMap((c) => c.runs.map((run) => ({ wallet: c.wallet, sig: run.buy_sig, at: run.buy_at, context: "front_run" as const })))),
  ).catch(() => 0);
  const prev = (() => { try { return JSON.parse(readFileSync(OUT, "utf8")) as { callers: typeof results }; } catch { return { callers: [] as typeof results }; } })();
  const merged = new Map(prev.callers.map((c) => [c.caller, c]));
  for (const r of results) merged.set(r.caller, r);
  writeFileSync(OUT, JSON.stringify({ generated_at: new Date().toISOString(), window: { pre_s: PRE_S, post_s: POST_S }, callers: [...merged.values()] }, null, 2) + "\n");
  const all = results.flatMap((r) => r.candidates);
  console.log(`\n  ${results.length} callers, ${all.length} candidates, ${all.filter((c) => c.proof.kind).length} proven; ${written} wallets updated in memory → ${OUT}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
