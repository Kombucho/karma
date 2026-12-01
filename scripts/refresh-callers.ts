/**
 * The Dreamer's caller pass: keep every graded caller's record moving. A caller keeps calling after we grade them, and
 * calls still open at grading time settle a day later; until someone opens their card, the grade, the board and every
 * memory layer reading their calls stay frozen at that first look. This re-reads their pump.fun callouts and stores
 * the new report, exactly as the wallet page does live (settled calls reused, only new and open ones priced).
 *
 *   npm run refresh-callers                       # up to REFRESH_MAX callers (default 40), most overdue first
 *   REFRESH_MAX=100 REFRESH_MINUTES=90 npm run refresh-callers
 *
 * Most overdue = open calls old enough to have settled, plus days since the last read. A caller read in the last
 * FRESH_HOURS is skipped. Stops at REFRESH_MINUTES of wall clock.
 *
 * Open calls are counted from the committed file only while it is the newest read. Counted from the file regardless,
 * the same 40 callers with the most open calls topped the list every day (the file doesn't change when the store
 * does), and for weeks the run re-read them and nobody else (found 1 Dec 2026).
 */
import { readdirSync } from "node:fs";
import path from "node:path";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const MAX = Number(process.env.REFRESH_MAX ?? 40);
const MINUTES = Number(process.env.REFRESH_MINUTES ?? 60);
const FRESH_HOURS = Number(process.env.REFRESH_FRESH_HOURS ?? 24);

async function main() {
  const { getLatestWalletReport } = await import("../src/lib/karma/data");
  const { scoreCallouts } = await import("../src/lib/karma/callouts");
  const { putStoredCallerReport } = await import("../src/lib/karma/caller-store");
  const { FactCache } = await import("../src/lib/karma/fact-cache");
  type Scored = import("../src/lib/karma/callouts").Scored;
  type PumpIdentity = import("../src/lib/karma/sources/pump-profile").PumpIdentity;

  const now = Math.floor(Date.now() / 1000);
  const wallets = readdirSync(path.join(process.cwd(), "validation")).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));

  // Rank: how much a fresh read would change. Open calls past 24h have settled by now; staleness adds a little. Open
  // calls come from the committed file, the last read's time from the store (one batched query), so ranking is quick;
  // only the callers picked are read in full.
  const { getStoredBoardReportsFor } = await import("../src/lib/karma/caller-store");
  const { readFileSync } = await import("node:fs");
  const stored = await getStoredBoardReportsFor(wallets);
  const ranked: Array<{ wallet: string; due: number; open: number; ageDays: number }> = [];
  for (const w of wallets) {
    let file: { computed_at: number; trust?: unknown; tokens: Array<{ status: string; entry_time?: number | null }> } | null = null;
    try { file = JSON.parse(readFileSync(path.join(process.cwd(), "validation", `${w}.json`), "utf8")); } catch {}
    if (!file?.trust) continue;
    const storedAt = stored.get(w)?.computed_at ?? 0;
    const last = Math.max(file.computed_at, storedAt);
    const ageDays = (now - last) / 86400;
    if (ageDays * 24 < FRESH_HOURS) continue;
    const open = storedAt > file.computed_at ? 0 : file.tokens.filter((t) => t.status !== "scored" && (t.entry_time ?? now) < now - 86400).length;
    ranked.push({ wallet: w, due: open + Math.min(ageDays, 30) / 3, open, ageDays });
  }
  ranked.sort((a, b) => b.due - a.due);
  const todo = ranked.slice(0, MAX);
  console.log(`  ${wallets.length} graded files, ${ranked.length} not read in ${FRESH_HOURS}h; refreshing ${todo.length} (open calls ${todo.reduce((a, x) => a + x.open, 0)})`);

  const stopAt = Date.now() + MINUTES * 60_000;
  let done = 0, moved = 0, newCalls = 0;
  for (const t of todo) {
    if (Date.now() > stopAt) { console.log(`  time's up after ${done}`); break; }
    const before = await getLatestWalletReport(t.wallet);
    if (!before) continue;
    try {
      const report = await scoreCallouts(t.wallet, {
        handle: before.handle ?? null,
        prior: (before.tokens ?? []) as Scored[],
        priorKind: before.kind === "apes" ? "apes" : "callouts",
        priorIdentity: (before.identity as PumpIdentity | undefined) ?? null,
        cache: new FactCache(),
        partial: false,
        reuseSettled: true,
      });
      await putStoredCallerReport(report);
      done++;
      const g0 = before.trust?.grade ?? "-", g1 = report.trust?.grade ?? "-";
      const n0 = before.tokens.filter((x) => x.status === "scored").length, n1 = report.tokens.filter((x) => x.status === "scored").length;
      if (g0 !== g1) moved++;
      newCalls += Math.max(0, report.tokens.length - before.tokens.length);
      console.log(`  @${before.handle ?? t.wallet.slice(0, 6)}: ${g0} → ${g1}, settled ${n0} → ${n1}, calls ${before.tokens.length} → ${report.tokens.length}`);
    } catch (e) {
      console.log(`  @${before.handle ?? t.wallet.slice(0, 6)}: skipped (${(e as Error).message.slice(0, 80)})`);
    }
  }
  console.log(`\n  refreshed ${done} callers: ${moved} changed grade, ${newCalls} new calls read`);
}

main().catch((e) => { console.error(e); process.exit(1); });
