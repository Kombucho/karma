/**
 * Re-score every stored dev report that isn't on the current dev model (DEV_PRIORS.version), worst-misgraded first:
 * the devs the old model graded S, then A, then the rest. Each is one devReport call (pump.fun creator list + the dev's
 * bags on launches that drew buyers + cached launch checks), stored as it goes, so a stopped run resumes where it was.
 *
 *   npm run dev-rescore            # all stale reports
 *   npm run dev-rescore -- 50      # at most 50
 *
 * pump.fun bans an IP around a thousand requests an hour; pumpFetch paces, and this adds a gap between devs.
 */

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

async function main() {
  const { db } = await import("../src/lib/karma/db");
  const { devReport } = await import("../src/lib/karma/dev-karma");
  const { serverCache, serverRpc } = await import("../src/lib/karma/registry");
  const { DEV_PRIORS } = await import("../src/lib/karma/scoring.config");

  const limit = Number(process.argv[2]) || Infinity;
  // pump.fun bans an IP for a while past ~1,000 requests an hour; dev-v4 reads every settled launch, so slow down here.
  const GAP_MS = Number(process.env.DEV_RESCORE_GAP_MS) || 2000;
  const c = db();
  if (!c) throw new Error("no database configured");

  type Row = { wallet: string; model: string; not_a_dev?: true; trust?: { grade: string } | null };
  const stale: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await c.from("wallet_facts").select("v").like("key", "devrep:%").range(from, from + 999);
    if (error) throw error;
    for (const { v } of data as Array<{ v: Row }>) if (v && !v.not_a_dev && v.model !== DEV_PRIORS.version) stale.push(v);
    if (data.length < 1000) break;
  }
  const rank = (r: Row) => "SABCDF".indexOf(r.trust?.grade ?? "F") + (r.trust ? 0 : 6);
  stale.sort((a, b) => rank(a) - rank(b));
  const todo = stale.slice(0, limit);
  console.log(`${stale.length} stale dev reports, re-scoring ${todo.length} on ${DEV_PRIORS.version}`);

  const moved: Record<string, number> = {};
  let failed = 0;
  for (const [i, r] of todo.entries()) {
    try {
      const next = await devReport(serverRpc, r.wallet, serverCache);
      const to = next?.trust ? next.trust.grade : (next?.standing?.kind ?? "ungraded");
      const k = `${r.trust?.grade ?? "-"}→${to}`;
      moved[k] = (moved[k] ?? 0) + 1;
      console.log(`${i + 1}/${todo.length} ${r.wallet.slice(0, 6)} ${k}${next?.trust ? ` ${next.trust.karma} · ${next.trust.verdict}` : next?.standing ? ` · ${next.standing.text}` : ""}`);
    } catch (e) {
      failed++;
      console.log(`${i + 1}/${todo.length} ${r.wallet.slice(0, 6)} failed: ${e instanceof Error ? e.message : e}`);
    }
    await new Promise((res) => setTimeout(res, GAP_MS));
  }
  console.log("\nmoves:", JSON.stringify(moved), failed ? `· ${failed} failed (still stale, rerun to retry)` : "");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

export {};
