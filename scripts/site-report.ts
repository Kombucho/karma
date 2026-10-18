/**
 * Karma's own traffic report from site_events (first-party, owner excluded at the source, kept past Vercel's 30 days).
 *   npx tsx --env-file=.env.local scripts/site-report.ts [days=7]
 */
import { db } from "../src/lib/karma/db";

type Ev = { t: string; kind: string; path: string | null; ref: string | null; country: string | null; device: string | null; vid: string | null; secs: number | null; data: Record<string, unknown> | null };

const days = Number(process.argv[2] ?? 7);
const med = (xs: number[]) => (xs.length ? [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] : null);
const top = (xs: (string | null)[], n = 8) =>
  [...xs.reduce((m, x) => m.set(x ?? "(none)", (m.get(x ?? "(none)") ?? 0) + 1), new Map<string, number>())].sort((a, b) => b[1] - a[1]).slice(0, n);

(async () => {
  const c = db();
  if (!c) throw new Error("no DB env");
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const rows: Ev[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await c.from("site_events").select("*").gte("t", since).order("t").range(from, from + 999);
    if (error) throw new Error(`site_events: ${error.message} (run the 2026-10-18 migration in db/schema.sql)`);
    rows.push(...((data ?? []) as Ev[]));
    if (!data || data.length < 1000) break;
  }
  const views = rows.filter((r) => r.kind === "view");
  const vids = new Set(views.map((r) => r.vid));
  const firstSeen = new Map<string, string>();
  for (const r of views) if (r.vid && !firstSeen.has(r.vid)) firstSeen.set(r.vid, r.t.slice(0, 10));
  const returning = [...vids].filter((v) => v && new Set(views.filter((r) => r.vid === v).map((r) => r.t.slice(0, 10))).size > 1).length;
  console.log(`last ${days} days: ${views.length} pageviews, ${vids.size} browsers, ${returning} came back on another day`);
  console.log("by day:", top(views.map((r) => r.t.slice(0, 10)), 31).sort().map(([d, n]) => `${d.slice(5)} ${n}`).join(" · "));
  console.log("referrers:", top(views.map((r) => r.ref)).map(([k, n]) => `${k} ${n}`).join(" · "));
  console.log("countries:", top(views.map((r) => r.country)).map(([k, n]) => `${k} ${n}`).join(" · "));
  console.log("devices:", top(views.map((r) => r.device)).map(([k, n]) => `${k} ${n}`).join(" · "));
  console.log("pages:", top(views.map((r) => (r.path ?? "").replace(/^\/(coin|w)\/.+/, "/$1/…"))).map(([k, n]) => `${k} ${n}`).join(" · "));
  const n = (k: string) => rows.filter((r) => r.kind === k);
  const done = n("scan_done"), quit = n("scan_abandon"), wait = n("scan_wait"), cached = n("scan_cached");
  console.log(`\ncoin scans: ${cached.length} instant (stored) · ${wait.length} waited for a fresh scan → ${done.length} finished, ${quit.length} left`);
  console.log(`  finished in median ${med(done.map((r) => r.secs ?? 0))}s; leavers gave up after median ${med(quit.map((r) => r.secs ?? 0))}s`);
  if (wait.length) console.log(`  fresh-scan completion ${Math.round((100 * done.length) / wait.length)}%`);
  console.log("  verdicts seen:", top([...done, ...cached].map((r) => String(r.data?.verdict ?? "none"))).map(([k, v]) => `${k} ${v}`).join(" · "));
  process.exit(0);
})();
