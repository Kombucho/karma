/**
 * One-off (21 Oct): copy wallet memory from the old `seen:<wallet>` blobs in wallet_facts into memory_sightings.
 * Idempotent (record_sightings skips what's there), so run it once before the deploy and once after, to catch
 * sightings the old code wrote in between. Then it checks every old sighting has its row. The old rows stay as
 * a backup; `--drop` deletes them once the check passes.
 *
 *   npx tsx scripts/move-memory.ts            # copy + check
 *   npx tsx scripts/move-memory.ts --drop     # copy + check, then delete the seen: rows
 */
import { db } from "../src/lib/karma/db";
import { listSightings, recordSightings, type Sighting } from "../src/lib/karma/wallet-memory";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

async function main() {
  const c = db();
  if (!c) throw new Error("SUPABASE_URL / SUPABASE_SECRET_KEY not set");
  const old = new Map<string, Sighting[]>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await c.from("wallet_facts").select("key, v").like("key", "seen:%").order("key").range(from, from + 999);
    if (error) throw new Error(`read failed at row ${from}: ${error.message}`);
    for (const r of data ?? []) {
      const s = (r.v as { sightings?: Sighting[] }).sightings;
      if (Array.isArray(s)) old.set(String(r.key).slice(5), s);
    }
    if (!data || data.length < 1000) break;
  }
  const items = [...old].flatMap(([wallet, list]) => list.map((s) => ({ wallet, s })));
  console.log(`${old.size} wallets, ${items.length} sightings in seen: rows`);
  let written = 0;
  for (let i = 0; i < items.length; i += 2000) {
    const n = await recordSightings(items.slice(i, i + 2000));
    written += n;
  }
  console.log(`${written} rows written to memory_sightings`);

  const now = await listSightings();
  const key = (w: string, s: Sighting) => `${w}|${s.kind}|${s.mint}|${s.with ?? ""}`;
  const have = new Set([...now].flatMap(([w, l]) => l.map((s) => key(w, s))));
  const missing = items.filter(({ wallet, s }) => !have.has(key(wallet, s)));
  const unsigned = [...now].flatMap(([w, l]) => l.map((s) => ({ w, s }))).filter(({ s }) => !s.sig).length;
  const oldUnsigned = items.filter(({ s }) => !s.sig).length;
  console.log(`check: ${missing.length} old sightings missing, memory_sightings holds ${have.size} (${unsigned} unsigned vs ${oldUnsigned} before)`);
  if (missing.length) {
    console.log(missing.slice(0, 5));
    process.exit(1);
  }
  if (!process.argv.includes("--drop")) return;
  let dropped = 0;
  const wallets = [...old.keys()];
  for (let i = 0; i < wallets.length; i += 200) {
    const { error, count } = await c.from("wallet_facts").delete({ count: "exact" }).in("key", wallets.slice(i, i + 200).map((w) => `seen:${w}`));
    if (error) throw new Error(`drop failed: ${error.message}`);
    dropped += count ?? 0;
  }
  console.log(`dropped ${dropped} seen: rows`);
}

main().catch((e) => { console.error(e); process.exit(1); });
