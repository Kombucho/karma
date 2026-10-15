/**
 * Trader read backfill: every stored ape/Fomo report gets, per settled coin, what copying the wallet in and out did
 * (engine/exit.ts tradeCopy), from the trades scripts/measure-traders.ts cached in .cache/trades. Then the trust
 * is re-read under the trader priors (TRUST_TRADER) and the report stored again. Wallets without cached trades are
 * left alone: their next look re-reads them live (needsRescore).
 *
 *   npx tsx scripts/backfill-trade-copy.ts            # dry run: grade moves
 *   npx tsx scripts/backfill-trade-copy.ts --write
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { applyTrust, tradesByMint, type CallerReport } from "../src/lib/karma/callouts";
import { listStoredCallerReports, putStoredCallerReport } from "../src/lib/karma/caller-store";
import { tradeCopy, type WalletTrade } from "../src/lib/karma/engine/exit";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

async function main() {
  const write = process.argv.includes("--write");
  const reports = (await listStoredCallerReports()).filter((r) => r.kind === "apes");
  const moves = new Map<string, number>();
  const floors = new Map<string, number>();
  let done = 0, skipped = 0;
  for (const r of reports) {
    const f = path.join(process.cwd(), ".cache", "trades", `${r.wallet}.json`);
    if (!existsSync(f)) { skipped++; continue; }
    const by = tradesByMint(JSON.parse(readFileSync(f, "utf8")) as WalletTrade[]);
    const before = (r as { trust?: { grade?: string } }).trust?.grade ?? "—";
    for (const t of r.tokens) {
      if (t.status !== "scored" || !by.has(t.mint)) continue;
      const entry = t.market_price_at_entry ?? t.entry_price;
      t.trade_copy = tradeCopy(by.get(t.mint)!, entry && t.price_24h != null ? t.price_24h / entry : null);
    }
    applyTrust(r);
    const tr = (r as { trust?: { grade?: string; floor?: string | null; karma?: number; dump_rate_observed?: number } }).trust;
    const after = tr?.grade ?? "—";
    if (tr) floors.set(`${after}:${tr.floor ?? "none"}`, (floors.get(`${after}:${tr.floor ?? "none"}`) ?? 0) + 1);
    moves.set(`${before}→${after}`, (moves.get(`${before}→${after}`) ?? 0) + 1);
    if (write) await putStoredCallerReport(r as CallerReport);
    done++;
  }
  console.log(`${done} trader reports re-read, ${skipped} without cached trades${write ? ", stored" : " (dry run)"}`);
  console.log("after, by floor: " + [...floors].sort().map(([k, n]) => `${k} ${n}`).join("  "));
  console.log([...moves].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join("  "));
}

main().catch((e) => { console.error(e); process.exit(1); });
