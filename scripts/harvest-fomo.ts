/**
 * Find Fomo traders on-chain, then match each to public identity evidence.
 *
 *   npm run harvest-fomo                 # → seed/fomo_traders.json
 *   npm run harvest-fomo -- --kols       # which sourced KOL wallets place their buys on Fomo
 *
 * Fomo pays its users' gas, so its relayer is the fee payer of every trade placed in the app (see FOMO_RELAYER).
 * Its signature history is a live feed of Fomo trades: we page back through it, read a stride of transactions,
 * and take the other signer (the trader) from each. Wallets are ranked by trades seen.
 *
 * Identity comes only from public evidence, never from Fomo itself: our KOL list (each entry sourced from X or
 * kolscan) and the X handle a wallet linked on its pump.fun profile. Unmatched wallets keep handle null; a human
 * adds sourced handles by hand (evidence_url), and the file keeps them across runs.
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { FileCache } from "../src/lib/karma/cache";
import { SolanaRpc, type SignatureInfo } from "../src/lib/karma/sources/solana";
import { FOMO_RELAYER } from "../src/lib/karma/callouts";
import { fetchPumpProfile } from "../src/lib/karma/sources/pump-profile";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const OUT = path.join(process.cwd(), "seed", "fomo_traders.json");
const PAGES = Number(process.env.FOMO_PAGES ?? 12); // ×1000 relayer signatures (~2 min of Fomo trading each)
const STRIDE = Number(process.env.FOMO_STRIDE ?? 4); // read every Nth transaction
const PROFILE_TOP = 150;

interface Trader {
  wallet: string;
  trades_seen: number;
  handle: string | null;
  /** kollector: listed as this handle's Fomo account by dethective's KOLlector (scripts/import-kollector.ts). */
  evidence: "kols" | "pump.fun" | "manual" | "kollector" | null;
  evidence_url: string | null;
  followers: number | null;
  pump_username: string | null;
}

interface RawTx { transaction: { message: { accountKeys: string[]; header: { numRequiredSignatures: number } } } }

/**
 * The other direction: every wallet in seed/kols.json already carries public handle evidence (their own X post,
 * or kolscan). Read each one's latest pump.fun buy and check its fee payer: the relayer means the buy was placed
 * on Fomo. Handle from the KOL list, Fomo use from the chain.
 */
async function fromKols(rpc: SolanaRpc, cache: FileCache) {
  const { pumpFetch } = await import("../src/lib/karma/callouts");
  const { txBalances } = await import("../src/lib/karma/sources/wallet-history");
  const kols = JSON.parse(await readFile(path.join(process.cwd(), "seed", "kols.json"), "utf8")) as Array<{ wallet_address: string; handle: string | null; source_url?: string; chain?: string }>;
  const existing = await readFile(OUT, "utf8").then((s) => JSON.parse(s) as { traders: Trader[] }, () => ({ traders: [] as Trader[] }));
  const byWallet = new Map(existing.traders.map((t) => [t.wallet, t]));
  let fomo = 0, checked = 0;
  for (const [i, k] of kols.entries()) {
    if (k.chain && k.chain !== "solana") continue;
    const res = await pumpFetch(`https://frontend-api-v3.pump.fun/user-trades/${k.wallet_address}?limit=20`).catch(() => null);
    const j = res?.ok ? ((await res.json().catch(() => null)) as { trades?: Array<{ isBuy: boolean; tx: string }> } | null) : null;
    const buys = (j?.trades ?? []).filter((t) => t.isBuy).slice(0, 2);
    if (!buys.length) continue;
    checked++;
    const payers = await Promise.all(buys.map((b) => txBalances(rpc, b.tx, cache).then((t) => t?.keys[0] ?? null, () => null)));
    if (!payers.includes(FOMO_RELAYER)) continue;
    fomo++;
    const prev = byWallet.get(k.wallet_address);
    byWallet.set(k.wallet_address, {
      wallet: k.wallet_address,
      trades_seen: prev?.trades_seen ?? 0,
      handle: k.handle,
      evidence: "kols",
      evidence_url: k.source_url ?? null,
      followers: prev?.followers ?? null,
      pump_username: prev?.pump_username ?? null,
    });
    console.log(`  [${i + 1}/${kols.length}] @${k.handle} trades on Fomo  ${k.wallet_address}`);
  }
  const traders = [...byWallet.values()].sort((a, b) => Number(!!b.handle) - Number(!!a.handle) || b.trades_seen - a.trades_seen);
  await writeFile(OUT, JSON.stringify({ generated_at: new Date().toISOString(), relayer: FOMO_RELAYER, traders }, null, 2) + "\n");
  console.log(`\n  ${checked} KOL wallets with recent pump.fun buys, ${fomo} place them on Fomo → ${OUT}`);
}

async function main() {
  const cache = new FileCache();
  const rpc = SolanaRpc.fromEnv(cache);
  if (process.argv.includes("--kols")) return fromKols(rpc, cache);
  const existing = await readFile(OUT, "utf8").then((s) => JSON.parse(s) as { traders: Trader[] }, () => ({ traders: [] as Trader[] }));
  const kept = new Map(existing.traders.map((t) => [t.wallet, t]));

  // 1. The relayer's recent signatures.
  const sigs: SignatureInfo[] = [];
  let before: string | undefined;
  for (let p = 0; p < PAGES; p++) {
    const page = await rpc.getSignatures(FOMO_RELAYER, before, 1000).catch(() => []);
    if (!page.length) break;
    sigs.push(...page);
    before = page[page.length - 1].signature;
  }
  const ok = sigs.filter((s) => !s.err);
  const span = ok.length ? ((ok[0].blockTime ?? 0) - (ok[ok.length - 1].blockTime ?? 0)) / 60 : 0;
  console.log(`  ${ok.length} relayer trades over ${span.toFixed(0)} min, reading every ${STRIDE}th`);

  // 2. The trader behind each sampled trade: the signer that isn't the relayer.
  const counts = new Map<string, number>();
  const sample = ok.filter((_, i) => i % STRIDE === 0);
  let done = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (sample.length) {
        const s = sample.shift()!;
        const tx = await rpc
          .call<RawTx | null>("getTransaction", [s.signature, { encoding: "json", maxSupportedTransactionVersion: 1 }])
          .catch(() => null);
        if (++done % 250 === 0) console.log(`  ${done} read, ${counts.size} traders`);
        if (!tx) continue;
        const m = tx.transaction.message;
        for (const k of m.accountKeys.slice(0, m.header.numRequiredSignatures)) {
          if (k !== FOMO_RELAYER) counts.set(k, (counts.get(k) ?? 0) + 1);
        }
      }
    }),
  );

  // 3. Public identity: the KOL list, then the pump.fun-linked X handle for the most active.
  const kols = JSON.parse(await readFile(path.join(process.cwd(), "seed", "kols.json"), "utf8")) as Array<{ wallet_address: string; handle: string | null; source_url?: string }>;
  const kolBy = new Map(kols.map((k) => [k.wallet_address, k]));
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  const traders: Trader[] = [];
  for (const [i, [wallet, n]] of ranked.entries()) {
    const prev = kept.get(wallet);
    const t: Trader = prev ? { ...prev, trades_seen: n } : { wallet, trades_seen: n, handle: null, evidence: null, evidence_url: null, followers: null, pump_username: null };
    const kol = kolBy.get(wallet);
    if (t.evidence !== "manual" && t.evidence !== "kollector" && kol?.handle) Object.assign(t, { handle: kol.handle, evidence: "kols", evidence_url: kol.source_url ?? null });
    if (i < PROFILE_TOP && t.evidence !== "manual" && t.evidence !== "kols" && t.evidence !== "kollector") {
      const id = await fetchPumpProfile(wallet).catch(() => null);
      if (id) {
        t.pump_username = id.username;
        t.followers = id.followers;
        if (id.x_username) Object.assign(t, { handle: id.x_username, evidence: "pump.fun", evidence_url: `https://pump.fun/profile/${wallet}` });
      }
    }
    traders.push(t);
  }
  // Hand-added and KOLlector-listed entries survive even when this run didn't see them trade.
  for (const t of kept.values()) if ((t.evidence === "manual" || t.evidence === "kollector") && !counts.has(t.wallet)) traders.push(t);

  const linked = traders.filter((t) => t.handle);
  await writeFile(OUT, JSON.stringify({ generated_at: new Date().toISOString(), relayer: FOMO_RELAYER, window_min: Math.round(span), traders }, null, 2) + "\n");
  console.log(`\n  ${traders.length} Fomo traders seen, ${linked.length} linked to a public handle`);
  for (const t of linked.slice(0, 25)) console.log(`    @${t.handle!.padEnd(18)} ${String(t.trades_seen).padStart(4)} trades  ${t.evidence}  ${t.wallet}`);
  console.log(`  → ${OUT}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
