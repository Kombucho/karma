/**
 * Backfill wallet memory from everything already stored: every settled launch check (launch:<mint>) writes its
 * creation-block buyers as sightings. Idempotent (sightings dedupe by kind + coin).
 *
 *   npm run remember                # creation-block buyers → sightings
 *   npm run remember -- --funders   # also resolve who first funded each buyer → "seeded" on the funder
 *
 * The funder pass is the fresh-wallet bundle: tools like Sumo can bundle with brand-new wallets every launch, so the
 * buyers never repeat, but the purse that funds them does. Only fresh buyers (history fits one signature page)
 * have a knowable first funder; exchanges and public services are dropped by the same gate the coin scan uses.
 */
import { db } from "../src/lib/karma/db";
import { FileCache } from "../src/lib/karma/cache";
import { SolanaRpc } from "../src/lib/karma/sources/solana";
import { walletFunder } from "../src/lib/karma/engine/coin";
import { funderGate } from "../src/lib/karma/sources/wallet-history";
import { SCORING } from "../src/lib/karma/scoring.config";
import { recordSightings, type Sighting } from "../src/lib/karma/wallet-memory";
import { rememberLaunch, type LaunchCheck } from "../src/lib/karma/sources/launch-check";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

async function main() {
  const c = db();
  if (!c) throw new Error("SUPABASE_URL / SUPABASE_SECRET_KEY not set");
  const funders = process.argv.includes("--funders");
  const cache = new FileCache();
  const rpc = funders ? SolanaRpc.fromEnv(cache) : null;
  let launches = 0, wallets = 0, seeded = 0;
  const seeds: Array<{ wallet: string; s: Sighting }> = [];
  for (let from = 0; ; from += 200) {
    const { data, error } = await c.from("wallet_facts").select("v").like("key", "launch:%").order("key").range(from, from + 199);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) {
      const check = r.v as LaunchCheck;
      if (!check?.creation) continue;
      wallets += await rememberLaunch(check);
      launches++;
      if (rpc) {
        for (const b of check.slot_buyers.filter((x) => !x.is_dev)) {
          const f = await walletFunder(rpc, b.wallet, cache).catch(() => null);
          if (!f?.funder || f.funder === check.creation.fee_payer) continue;
          seeds.push({ wallet: f.funder, s: { kind: "seeded", mint: check.mint, at: check.creation.block_time, with: b.wallet, sol: f.funded_sol, slot: check.creation.slot } });
        }
        if (launches % 25 === 0) console.log(`  ${launches} launches, ${seeds.length} funder links`);
      }
    }
    if (!data || data.length < 200) break;
  }
  if (rpc && seeds.length) {
    // A funder behind bundlers on several launches is either the crew's purse or a public service (an exchange
    // hot wallet funds everyone). Keep funders seen on 2+ launches that the service gate doesn't flag.
    const byFunder = new Map<string, Set<string>>();
    for (const x of seeds) byFunder.set(x.wallet, (byFunder.get(x.wallet) ?? new Set()).add(x.s.mint));
    const keep = new Set<string>();
    for (const [funder, mints] of byFunder) {
      if (mints.size < 2) continue;
      const gate = await funderGate(rpc, funder, cache, { farmRecipients: SCORING.coin.farmRecipients, exchangeBalanceSol: SCORING.coin.exchangeBalanceSol, fanoutSampleTx: SCORING.coin.fanoutSampleTx, serviceSpanHours: SCORING.coin.serviceSpanHours }).catch(() => null);
      if (gate?.exchange) continue;
      keep.add(funder);
    }
    seeded = await recordSightings(seeds.filter((x) => keep.has(x.wallet)));
    console.log(`  ${keep.size} funders seeded bundlers on 2+ launches (services dropped)`);
  }
  console.log(`  ${launches} launches remembered, ${wallets} sightings written${rpc ? `, ${seeded} funder sightings recorded` : ""}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
