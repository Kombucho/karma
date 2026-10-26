/**
 * Re-grade every wallet whose callouts came in through an export (wallet_facts calls:<wallet>, see
 * scripts/import-callouts.ts), without waiting for a visitor to open each page.
 *
 *   KARMA_BATCH=1 GMGN_GAP_MS=3000 GMGN_BREAKER_KEY=gmgn:breaker:batch npx tsx scripts/regrade-imported.ts
 *
 * Candles: GeckoTerminal with one retry, GMGN's 15-minute candles when it refuses (callouts.ts evaluateCallout);
 * settled windows are kept for good (gkline:), so nothing is fetched twice. Trades for the "sold into you" axis come
 * from the RPC pool (QuickNode, Alchemy, Shyft for the last month). Calls already settled in the stored report are
 * reused, so a wallet graded before 22 Oct only prices its newer calls.
 *
 * Resumable: done wallets are listed in .cache/regrade-imported.json. When GMGN refuses, the batch waits for its own
 * breaker (never production's: GMGN_BREAKER_KEY) to reopen and carries on.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { db } from "../src/lib/karma/db";
import { FactCache } from "../src/lib/karma/fact-cache";
import { getLatestWalletReport, identityFor } from "../src/lib/karma/data";
import { UNPRICED_NOTE, fetchSolPrice, scoreCallouts, type Scored } from "../src/lib/karma/callouts";
import { putStoredCallerReport } from "../src/lib/karma/caller-store";
import type { PumpIdentity } from "../src/lib/karma/sources/pump-profile";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const STATE = ".cache/regrade-imported.json";
type State = { done: Record<string, { at: string; grade: string | null; karma: number | null; calls: number; priced: number; gmgn: number; error?: string; unpriced?: number; passes?: number; linked?: number; rev?: number }> };
/** A wallet whose calls couldn't all be priced (GMGN refused mid-wallet) goes round again, up to this many times. */
const MAX_PASSES = 3;
const REV = 3;
const load = (): State => { try { return JSON.parse(readFileSync(STATE, "utf8")) as State; } catch { return { done: {} }; } };
const save = (s: State) => { mkdirSync(".cache", { recursive: true }); writeFileSync(STATE, JSON.stringify(s, null, 1)); };

async function breakerWait(): Promise<void> {
  const key = process.env.GMGN_BREAKER_KEY ?? "gmgn:breaker";
  for (;;) {
    const { data } = (await db()?.from("wallet_facts").select("v").eq("key", key).maybeSingle()) ?? { data: null };
    const until = Number((data?.v as { until?: number } | undefined)?.until ?? 0);
    if (until <= Date.now()) return;
    console.log(`  GMGN breaker open until ${new Date(until).toISOString().slice(11, 19)}: waiting`);
    await new Promise((r) => setTimeout(r, Math.min(until - Date.now() + 5000, 5 * 60_000)));
  }
}

async function main() {
  if (process.env.KARMA_BATCH !== "1") throw new Error("run with KARMA_BATCH=1 (and GMGN_BREAKER_KEY set apart from production's)");
  const c = db();
  if (!c) throw new Error("no store configured");
  const wallets: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await c.from("wallet_facts").select("key").like("key", "calls:%").order("key").range(from, from + 999);
    if (error) throw new Error(error.message);
    wallets.push(...(data ?? []).map((r) => String(r.key).slice(6)));
    if (!data || data.length < 1000) break;
  }
  const state = load();
  // rev: the grading revision a wallet was last done with. 2 (26 Oct): linked wallets, and stored exits kept when
  // trades weren't read. 3: grade pending. Wallets done before it go round once more.
  const todo = wallets.filter((w) => !state.done[w] || state.done[w].error || (state.done[w].rev ?? 0) < REV || ((state.done[w].unpriced ?? 0) > 0 && (state.done[w].passes ?? 1) < MAX_PASSES));
  console.log(`${wallets.length} imported wallets, ${todo.length} to grade (re-run the script for wallets left with unpriced calls)`);
  const solPrice = await fetchSolPrice();
  const t0 = Date.now();

  for (const [i, wallet] of todo.entries()) {
    await breakerWait();
    const started = Date.now();
    try {
      const current = await getLatestWalletReport(wallet);
      const report = await scoreCallouts(wallet, {
        handle: current?.handle ?? identityFor(wallet)?.handle ?? null,
        prior: (current?.kind === "apes" ? [] : (current?.tokens ?? [])) as Scored[],
        priorKind: "callouts",
        priorIdentity: (current?.identity as PumpIdentity | undefined) ?? null,
        cache: new FactCache(),
        solPrice,
        partial: true,
        reuseSettled: true,
        callsOnly: true,
        log: process.env.VERBOSE ? (l) => console.log(`   ${((Date.now() - started) / 1000).toFixed(0)}s ${l}`) : undefined,
      });
      await putStoredCallerReport(report);
      const priced = report.tokens.filter((t) => (t as Scored).status === "scored").length;
      const gmgn = report.tokens.filter((t) => (t as Scored).price_source === "gmgn").length;
      const unpriced = report.tokens.filter((t) => t.notes.includes(UNPRICED_NOTE)).length;
      state.done[wallet] = { at: new Date().toISOString(), grade: report.trust?.grade ?? null, karma: report.trust?.karma ?? null, calls: report.tokens.length, priced, gmgn, unpriced, passes: (state.done[wallet]?.passes ?? 0) + 1, linked: report.tokens.filter((t) => (t as Scored).linked_exit).length, rev: REV };
      const left = (todo.length - i - 1) * ((Date.now() - t0) / (i + 1));
      console.log(`${i + 1}/${todo.length} ${wallet.slice(0, 6)} ${report.trust?.grade ?? "-"} ${priced}/${report.tokens.length} priced (${gmgn} GMGN, ${unpriced} left for a later pass, ${state.done[wallet].linked} sold via a linked wallet) ${((Date.now() - started) / 1000).toFixed(0)}s · ~${(left / 3_600_000).toFixed(1)}h left`);
    } catch (e) {
      state.done[wallet] = { at: new Date().toISOString(), grade: null, karma: null, calls: 0, priced: 0, gmgn: 0, error: String(e).slice(0, 200) };
      console.log(`${i + 1}/${todo.length} ${wallet.slice(0, 6)} failed: ${String(e).slice(0, 120)}`);
    }
    save(state);
  }
  const done = Object.values(state.done);
  console.log(`done: ${done.filter((d) => d.grade).length} graded, ${done.filter((d) => !d.grade && !d.error).length} too thin, ${done.filter((d) => d.error).length} failed`);
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
