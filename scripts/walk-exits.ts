/**
 * Walk a caller's trades back over the whole 90 days and time the exits a live look left unread. A live look walks
 * the wallet's transactions inside a 50-second round, so its trade log often reaches back only a week or two, and
 * every call older than that has no exit read; past 25% unread the letter is held at B (1 Dec 2026: 221 of 226
 * unread exits on 22 re-read S and A callers were calls older than the log's reach). This needs the chain only, not
 * pump.fun: it fills the wallet's trade log (wtrades:), re-labels the stored calls from it and stores the report again.
 *
 *   WALK_WALLETS=<wallet,wallet> npx tsx scripts/walk-exits.ts            # dry run: what the fuller log changes
 *   WALK_WALLETS=<wallet,wallet> WALK_MINUTES=6 npx tsx scripts/walk-exits.ts --write
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const DAY = 86400;
const MINUTES = Number(process.env.WALK_MINUTES ?? 5);

async function main() {
  const write = process.argv.includes("--write");
  const wallets = (process.env.WALK_WALLETS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const { getStoredCallerReport, putStoredCallerReport } = await import("../src/lib/karma/caller-store");
  const { applyTrust, relabelFromTrades, tradesByMint } = await import("../src/lib/karma/callouts");
  const { onchainTrades } = await import("../src/lib/karma/sources/onchain-trades");
  const { FactCache } = await import("../src/lib/karma/fact-cache");
  type Scored = import("../src/lib/karma/callouts").Scored;
  const day = (s: number) => new Date(s * 1000).toISOString().slice(0, 10);
  const { exitRead } = await import("../src/lib/karma/engine/rules");
  const unread = (toks: Scored[]) => toks.filter((t) => t.status === "scored" && !exitRead(t as Parameters<typeof exitRead>[0])).length;

  for (const wallet of wallets) {
    const report = await getStoredCallerReport(wallet);
    if (!report || report.kind === "apes") { console.log(`  ${wallet.slice(0, 8)}: no stored caller report, skipped`); continue; }
    const who = `@${report.handle ?? wallet.slice(0, 8)}`;
    const since = report.computed_at - 91 * DAY;
    const cache = new FactCache();
    // A read of a log that already exists walks ~12 s (onchain-trades.ts): keep reading until it covers the window.
    const stopAt = Date.now() + MINUTES * 60_000;
    // A read that fails (every RPC throttled at once) counts as a stall: the log keeps what earlier reads walked.
    const read = () => onchainTrades(wallet, since, cache, { deadline: stopAt }).catch(() => null);
    let got = await read();
    let stalls = 0;
    while ((!got || !got.complete) && Date.now() < stopAt && stalls < 5) {
      const before = got?.reach ?? Infinity;
      const next = await read();
      stalls = next && next.reach < before ? 0 : stalls + 1;
      if (!next) await new Promise((r) => setTimeout(r, 20_000));
      got = next ?? got;
    }
    if (!got) { console.log(`  ${who.padEnd(18)} trades unreadable this run (RPC), left as it is`); continue; }
    const by = tradesByMint(got.trades);
    const toks = report.tokens as Scored[];
    const g0 = report.trust?.grade ?? "-", k0 = report.trust?.karma ?? "-", u0 = unread(toks), d0 = toks.filter((t) => t.label === "DUMP").length;
    let timed = 0;
    for (const t of toks) {
      // Only calls the log covers: an older one stays as it was read before, never "didn't buy".
      if (!t.entry_time || t.entry_time - 3600 < got.reach || !by.has(t.mint)) continue;
      if (relabelFromTrades(t, by.get(t.mint)!)) timed++;
    }
    applyTrust(report);
    const scored = toks.filter((t) => t.status === "scored").length;
    console.log(`  ${who.padEnd(18)} log ${String(got.trades.length).padStart(4)} trades back to ${day(got.reach)}${got.complete ? "" : " (not the whole window)"} · exits unread ${u0} → ${unread(toks)} of ${scored} · sold into you ${d0} → ${toks.filter((t) => t.label === "DUMP").length} · ${g0} ${k0} → ${report.trust?.grade ?? "pending"} ${report.trust?.karma ?? ""} (${timed} timed)`);
    if (write) {
      await putStoredCallerReport(report);
      // The report keeps its read time (no callouts were read again), so `npm run pull-live` would not see it as newer:
      // the caller's file takes the re-timed calls here.
      const file = path.join(process.cwd(), "validation", `${wallet}.json`);
      const filed = await readFile(file, "utf8").then((x) => JSON.parse(x), () => null);
      if (filed && filed.computed_at <= report.computed_at) await writeFile(file, JSON.stringify(filed.identity && !report.identity ? { ...report, identity: filed.identity } : report, null, 2));
    }
  }
  console.log(write ? "  ✓ stored" : "  (dry-run — pass --write to store)");
}

main().catch((e) => { console.error(e); process.exit(1); });
