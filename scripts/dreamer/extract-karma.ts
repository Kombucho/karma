/**
 * Dreamer material, Karma's half: every coin whose FIRST scan falls in [since, now - 6h], with that first scan's
 * headline, its wallet sightings and the first run's own scan (summary.first_scan, kept since 19 Nov 2026) or else the
 * stored scan (the builder keeps only static fields when that was refreshed more than an hour after first sight). Read-only.
 *
 *   npx tsx scripts/dreamer/extract-karma.ts <out.json> [since=YYYY-MM-DD, default 30 days back]
 */
import { writeFileSync } from "node:fs";
import { db } from "../../src/lib/karma/db";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const out = process.argv[2];
if (!out) throw new Error("usage: extract-karma.ts <out.json> [since]");
const since = process.argv[3] ? new Date(process.argv[3]).getTime() : Date.now() - 30 * 86400_000;
const until = Date.now() - 6 * 3600_000;

(async () => {
  const c = db();
  if (!c) throw new Error("no Supabase env");
  // First run per mint: page through every run in the window, oldest first.
  const first = new Map<string, Record<string, unknown>>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await c.from("scan_runs").select("*").gte("t", new Date(since).toISOString()).order("t").range(from, from + 999);
    if (error) throw error;
    if (!data?.length) break;
    for (const r of data) if (!first.has(r.mint as string)) first.set(r.mint as string, r);
  }
  // A coin scanned before the window is not new here, even if it was scanned again inside it.
  const rows = [];
  for (const run of first.values()) {
    if (new Date(run.t as string).getTime() > until) continue;
    const { data: before } = await c.from("scan_runs").select("id").eq("mint", run.mint as string).lt("t", new Date(since).toISOString()).limit(1);
    if (before?.length) continue;
    const { data: sightings } = await c.from("wallet_sightings").select("wallet,rank,pct,roles,detail,t").eq("run_id", run.id as number);
    // The first run's own scan when it kept one (since 19 Nov 2026); else the stored scan, which may be a later one.
    const summary = (run.summary ?? {}) as Record<string, unknown>;
    const firstScan = summary.first_scan ?? null;
    delete summary.first_scan;
    const { data: cs } = firstScan ? { data: null } : await c.from("coin_scans").select("scan,updated_at").eq("mint", run.mint as string).maybeSingle();
    rows.push({ mint: run.mint, run, sightings: sightings ?? [], coin_scan: firstScan ?? cs?.scan ?? null, coin_scan_updated: firstScan ? run.t : (cs?.updated_at ?? null) });
  }
  writeFileSync(out, JSON.stringify(rows));
  console.log(`${rows.length} coins first scanned ${new Date(since).toISOString().slice(0, 10)} → ${new Date(until).toISOString().slice(0, 16)}, ${rows.reduce((a, r) => a + r.sightings.length, 0)} sightings → ${out}`);
})();
