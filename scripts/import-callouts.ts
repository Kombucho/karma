/**
 * Import a pump.fun callouts export into Karma, so wallets keep being graded on their calls while pump.fun's callout
 * list sits behind a Cloudflare challenge (since 22 Oct 2026). The export is collected in Pedro's own browser session;
 * scripts/callouts-export-to-json.py turns its .xlsx into the JSON read here.
 *
 *   python3 -I scripts/callouts-export-to-json.py export.xlsx calls.json
 *   npx tsx scripts/import-callouts.ts calls.json [--dry]
 *
 * Writes, all idempotent (a re-import of the same or a newer export merges by callout):
 *   calls:<wallet>     the wallet's callouts in pump.fun's shape (callouts.ts fetchCallouts falls back to them)
 *   coincalls:<mint>   the coin's remembered callers (coin-callers.ts)
 *   seed/pump_x.json   X handles the export shows as linked on pump.fun, merged by wallet
 */
import { readFileSync, writeFileSync } from "node:fs";
import { db } from "../src/lib/karma/db";
import { MemoryCache } from "../src/lib/karma/cache";
import { getSolPriceUsd } from "../src/lib/karma/sources/dexscreener";
import { IMPORTED_KEY, type ImportedCalls, type PumpCallout } from "../src/lib/karma/callouts";
import { rememberCallouts } from "../src/lib/karma/coin-callers";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

type Row = Record<string, string | number | null>;
const num = (v: unknown) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const SUPPLY = 1e9; // every pump.fun coin
const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

async function main() {
  const [file, ...flags] = process.argv.slice(2);
  const dry = flags.includes("--dry");
  if (!file) throw new Error("usage: tsx scripts/import-callouts.ts <calls.json> [--dry]");
  const doc = JSON.parse(readFileSync(file, "utf8")) as { readme?: Record<string, string>; calls: Row[]; traders: Row[] };
  const collected = String(doc.readme?.["Leaderboards as of"] ?? new Date().toISOString());
  const source = `pump.fun app export (${collected})`;
  const solUsd = await getSolPriceUsd(new MemoryCache());
  if (!solUsd) throw new Error("no SOL price: the call prices need one");
  console.log(`${doc.calls.length} callouts · SOL $${solUsd.toFixed(2)} · ${source}${dry ? " · DRY" : ""}`);

  // Per wallet, pump.fun's callout shape.
  const byWallet = new Map<string, PumpCallout[]>();
  const byMint = new Map<string, Array<{ userId: string; createdAt: number; marketCap: number | null; multiple: number | null; maxMultiplier: number | null; thesis: string | null }>>();
  let skipped = 0;
  for (const r of doc.calls) {
    const wallet = String(r["Profile wallet"] ?? "");
    const mint = String(r["Mint"] ?? "");
    const at = num(r["Callout time (UTC)"]);
    const mcap = num(r["MC at callout USD"]);
    if (!B58.test(wallet) || !B58.test(mint) || !at || !mcap) { skipped++; continue; }
    const price = mcap / SUPPLY / solUsd;
    const multiple = num(r["Multiple now"]);
    const peak = num(r["Peak multiple"]) ?? multiple ?? 1;
    const thesis = r["Thesis (first 300 chars)"] ? String(r["Thesis (first 300 chars)"]) : null;
    const c: PumpCallout = {
      calloutId: `import:${wallet}:${mint}:${at}`, coinMint: mint, createdAt: at, calloutPrice: price,
      maxMultiplier: peak, maxMultiplierAt: num(r["Peak at (UTC)"]) ?? at, maxPriceSol: price * peak, multiple: multiple ?? 0, thesis,
    };
    byWallet.set(wallet, [...(byWallet.get(wallet) ?? []), c]);
    byMint.set(mint, [...(byMint.get(mint) ?? []), { userId: wallet, createdAt: at, marketCap: mcap, multiple, maxMultiplier: peak, thesis }]);
  }
  console.log(`${byWallet.size} wallets, ${byMint.size} coins, ${skipped} rows skipped (missing wallet, coin, time or market cap)`);

  // 1. calls:<wallet>, merged with what an earlier import stored.
  const c = db();
  if (!c) throw new Error("no store configured");
  const wallets = [...byWallet.keys()];
  const prior = new Map<string, ImportedCalls>();
  for (let i = 0; i < wallets.length; i += 100) {
    const { data, error } = await c.from("wallet_facts").select("key, v").in("key", wallets.slice(i, i + 100).map(IMPORTED_KEY));
    if (error) throw new Error(`read failed: ${error.message}`);
    for (const r of data ?? []) prior.set(String(r.key).slice(6), r.v as ImportedCalls);
  }
  const rows = wallets.map((w) => {
    const merged = new Map<string, PumpCallout>();
    for (const x of [...(prior.get(w)?.callouts ?? []), ...byWallet.get(w)!]) merged.set(`${x.coinMint}:${x.createdAt}`, x);
    const v: ImportedCalls = { v: 1, source, collected_at: collected, callouts: [...merged.values()].sort((a, b) => b.createdAt - a.createdAt) };
    return { key: IMPORTED_KEY(w), v, exp: null, updated_at: new Date().toISOString() };
  });
  if (!dry) {
    for (let i = 0; i < rows.length; i += 50) {
      const { error } = await c.from("wallet_facts").upsert(rows.slice(i, i + 50), { onConflict: "key" });
      if (error) throw new Error(`write failed at ${i}: ${error.message}`);
    }
  }
  console.log(`calls: ${rows.length} wallets written (${prior.size} merged with an earlier import)`);

  // 2. coincalls:<mint>, ten coins at a time.
  const mints = [...byMint.keys()];
  let done = 0;
  if (!dry) {
    for (let i = 0; i < mints.length; i += 10) {
      await Promise.all(mints.slice(i, i + 10).map((m) => rememberCallouts(m, byMint.get(m)!)));
      done += Math.min(10, mints.length - i);
      if (done % 1000 < 10) console.log(`  coin memory ${done}/${mints.length}`);
    }
  }
  console.log(`coincalls: ${dry ? 0 : mints.length} coins merged`);

  // 3. X handles shown on pump.fun, into seed/pump_x.json by wallet.
  const seedPath = "seed/pump_x.json";
  type Account = { username: string | null; x_username: string; svm: string | null; evm: string | null; followers: number | null; banned: boolean; checked_at: string };
  const seed = JSON.parse(readFileSync(seedPath, "utf8")) as { accounts: Account[]; [k: string]: unknown };
  const known = new Set(seed.accounts.map((a) => a.svm).filter(Boolean));
  let added = 0;
  for (const t of doc.traders) {
    const wallet = String(t["Wallet"] ?? "");
    const x = String(t["X"] ?? "");
    if (!B58.test(wallet) || !x.startsWith("@") || known.has(wallet)) continue;
    seed.accounts.push({ username: t["Username"] ? String(t["Username"]) : null, x_username: x.slice(1), svm: wallet, evm: null, followers: null, banned: false, checked_at: new Date(Date.parse(collected.replace(" UTC", "Z").replace(" ", "T")) || Date.now()).toISOString() });
    known.add(wallet);
    added++;
  }
  if (!dry && added) writeFileSync(seedPath, JSON.stringify(seed, null, 1) + "\n");
  console.log(`pump_x: ${added} X handles added`);
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
