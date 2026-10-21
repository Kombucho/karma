/**
 * One-off (21 Oct): My Karma's check lists were written under `seen:<wallet>`, wallet memory's key, so each could
 * overwrite the other. checks.ts now uses `checks:<wallet>`; this moves the rows already written. A `seen:` row is
 * moved only while it holds a check list ({ coins }), merged into any `checks:` row by mint (earliest check kept),
 * then deleted. Safe to run twice; run it again after the deploy to catch rows the old code wrote meanwhile.
 *
 *   npx tsx scripts/move-checks.ts            # dry run
 *   npx tsx scripts/move-checks.ts --write
 */
import { db } from "../src/lib/karma/db";
import type { Check } from "../src/lib/karma/checks";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

async function main() {
  const c = db();
  if (!c) throw new Error("SUPABASE_URL / SUPABASE_SECRET_KEY not set");
  const write = process.argv.includes("--write");
  const stray: Array<{ wallet: string; coins: Check[] }> = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await c.from("wallet_facts").select("key, v").like("key", "seen:%").order("key").range(from, from + 999);
    if (error) throw new Error(`read failed at row ${from}: ${error.message}`);
    for (const r of data ?? []) {
      const v = r.v as { coins?: Check[]; sightings?: unknown };
      if (Array.isArray(v?.coins) && !Array.isArray(v?.sightings)) stray.push({ wallet: String(r.key).slice(5), coins: v.coins });
    }
    if (!data || data.length < 1000) break;
  }
  console.log(`${stray.length} check lists under seen:`);
  for (const { wallet, coins } of stray) {
    const { data: have, error } = await c.from("wallet_facts").select("v").eq("key", `checks:${wallet}`).maybeSingle();
    if (error) throw new Error(`read checks:${wallet}: ${error.message}`);
    const byMint = new Map<string, Check>();
    for (const x of [...((have?.v as { coins?: Check[] } | undefined)?.coins ?? []), ...coins]) {
      const prev = byMint.get(x.mint);
      byMint.set(x.mint, !prev ? x : prev.at <= x.at ? { ...x, ...prev } : { ...prev, ...x });
    }
    const merged = [...byMint.values()].sort((a, b) => ((b as { last?: number }).last ?? b.at) - ((a as { last?: number }).last ?? a.at)).slice(0, 100);
    console.log(`  ${wallet}: ${coins.length} moved, ${merged.length} in checks: after`);
    if (!write) continue;
    const up = await c.from("wallet_facts").upsert({ key: `checks:${wallet}`, v: { coins: merged }, exp: null, updated_at: new Date().toISOString() }, { onConflict: "key" });
    if (up.error) throw new Error(`write checks:${wallet}: ${up.error.message}`);
    // Delete only if it's still a check list: a sighting written since then makes it memory again.
    const del = await c.from("wallet_facts").delete().eq("key", `seen:${wallet}`).is("v->sightings", null);
    if (del.error) throw new Error(`delete seen:${wallet}: ${del.error.message}`);
  }
  if (!write && stray.length) console.log("dry run: --write to move");
}

main();
