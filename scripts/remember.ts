/**
 * Backfill wallet memory from everything already stored: every settled launch check (launch:<mint>) writes its
 * creation-block buyers as sightings. Idempotent (sightings dedupe by kind + coin).
 *
 *   npm run remember
 */
import { db } from "../src/lib/karma/db";
import { rememberLaunch, type LaunchCheck } from "../src/lib/karma/sources/launch-check";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

async function main() {
  const c = db();
  if (!c) throw new Error("SUPABASE_URL / SUPABASE_SECRET_KEY not set");
  let launches = 0, wallets = 0;
  for (let from = 0; ; from += 200) {
    const { data, error } = await c.from("wallet_facts").select("v").like("key", "launch:%").order("key").range(from, from + 199);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) {
      const check = r.v as LaunchCheck;
      if (!check?.creation) continue;
      wallets += await rememberLaunch(check);
      launches++;
    }
    if (!data || data.length < 200) break;
  }
  console.log(`  ${launches} launches remembered, ${wallets} wallet rows written`);
}

main().catch((e) => { console.error(e); process.exit(1); });
