/**
 * One-off (19 Nov 2026): give each coin's first scan run its first_scan where coin_scans still holds that very scan
 * (stored within an hour of the first run). A coin rescanned later lost its first scan for good; those stay without.
 * Never overwrites a first_scan already kept. Dry run unless --write.
 *
 *   npx tsx scripts/backfill-first-scans.ts [--write]
 */
import { db } from "../src/lib/karma/db";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}
const write = process.argv.includes("--write");

(async () => {
  const c = db();
  if (!c) throw new Error("no Supabase env");
  const first = new Map<string, { id: number; t: number; summary: Record<string, unknown> | null }>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await c.from("scan_runs").select("id,mint,t,summary").order("t").order("id").range(from, from + 999);
    if (error) throw error;
    if (!data?.length) break;
    for (const r of data) if (!first.has(r.mint)) first.set(r.mint, { id: r.id, t: Date.parse(r.t) / 1000, summary: r.summary });
  }
  const stored = new Map<string, number>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await c.from("coin_scans").select("mint,updated_at").order("mint").range(from, from + 999);
    if (error) throw error;
    if (!data?.length) break;
    for (const r of data) stored.set(r.mint, Date.parse(r.updated_at) / 1000);
  }
  const todo = [...first].filter(([m, r]) => !r.summary?.first_scan && stored.has(m) && Math.abs(stored.get(m)! - r.t) <= 3600);
  const kept = [...first.values()].filter((r) => r.summary?.first_scan).length;
  console.log(`${first.size} coins with runs, ${kept} already keep a first scan, ${stored.size} stored scans, ${todo.length} still hold the first scan`);
  if (!write) return console.log("dry run: --write to copy");
  let done = 0;
  for (const [mint, r] of todo) {
    const { data } = await c.from("coin_scans").select("scan,updated_at").eq("mint", mint).maybeSingle();
    if (!data || Math.abs(Date.parse(data.updated_at) / 1000 - r.t) > 3600) continue; // rescanned since the listing
    const { error } = await c.from("scan_runs").update({ summary: { ...(r.summary ?? {}), first_scan: data.scan } }).eq("id", r.id);
    if (!error) done++;
    if (done % 200 === 0) console.log(done);
  }
  console.log(`copied ${done} first scans`);
})();
