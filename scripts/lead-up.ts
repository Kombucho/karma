/**
 * The lead-up to a call, in reasoning rounds (src/lib/karma/leadup.ts): observe → deduce → induce.
 * Trades come from what the side-wallet hunt cached (no swap-api calls); prices from GeckoTerminal 1-minute USD
 * candles on the coin's deepest pool (cached for good once the window is past).
 *
 *   npx tsx scripts/lead-up.ts                   # all graded callers with cached calls → data/lead-up.json
 *   npx tsx scripts/lead-up.ts --no-price        # skip the candle reads
 *   npx tsx scripts/lead-up.ts <handle|wallet>   # also print that caller's round-1 claims in full
 *
 * A null round runs beside the real one: the same calls with the callers shuffled between them (each keeps its
 * number of calls). Whatever round 1 still "finds" there is what chance alone produces at this bar.
 */
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { FileCache } from "../src/lib/karma/cache";
import { POST_S, type CoinTrade } from "../src/lib/karma/side-wallets";
import { gtJson, getCandles, MINUTE_1 } from "../src/lib/karma/sources/geckoterminal";
import { LEAD_S, deduce, induce, observe, type CallObs, type Conclusion } from "../src/lib/karma/leadup";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const DIR = path.join(process.cwd(), "validation");
const OUT = path.join(process.cwd(), "data", "lead-up.json");
const MAX_CALLS = 30;
const NULL_RUNS = 5;

interface Token { mint: string; symbol: string | null; status: string; label?: string; entry_time: number | null }
interface Report { wallet: string; handle: string | null; identity?: { x_username?: string | null } | null; trust?: { grade: string } | null; tokens: Token[] }

const cache = new FileCache();

/** The coin's deepest GeckoTerminal pool (null when GT doesn't index one). */
async function poolOf(mint: string): Promise<string | null> {
  const key = `gt_pool_deepest:${mint}`;
  const hit = await cache.get<string>(key);
  if (hit !== undefined) return hit || null;
  try {
    const j = await gtJson<{ data?: Array<{ attributes?: { address?: string; reserve_in_usd?: string } }> }>(`/networks/solana/tokens/${mint}/pools?page=1`);
    const best = (j.data ?? []).map((p) => p.attributes ?? {}).sort((a, b) => Number(b.reserve_in_usd ?? 0) - Number(a.reserve_in_usd ?? 0))[0];
    await cache.set(key, best?.address ?? "");
    return best?.address ?? null;
  } catch {
    return null;
  }
}

async function closesBefore(mint: string, ape: number): Promise<Array<[number, number]> | null> {
  const pool = await poolOf(mint);
  if (!pool) return null;
  const cs = await getCandles(pool, mint, MINUTE_1, ape - LEAD_S - 120, ape, cache, 1, "usd").catch(() => []);
  return cs.length >= 5 ? cs.map((c) => [c.t, c.c] as [number, number]) : null;
}

async function main() {
  const args = process.argv.slice(2);
  const focus = args.filter((a) => !a.startsWith("-"));
  const withPrice = !args.includes("--no-price");
  const reports = readdirSync(DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(readFileSync(path.join(DIR, f), "utf8")) as Report)
    .filter((r) => r.trust);
  const handle = new Map(reports.map((r) => [r.wallet, r.identity?.x_username ?? r.handle ?? r.wallet.slice(0, 6)]));

  // Round 0.
  const jobs: Array<{ r: Report; t: Token; trades: CoinTrade[]; after: CoinTrade[] | null }> = [];
  for (const r of reports) {
    const toks = r.tokens
      .filter((t) => t.status === "scored" && t.entry_time && !t.mint.startsWith("0x"))
      .sort((a, b) => b.entry_time! - a.entry_time!)
      .slice(0, MAX_CALLS);
    for (const t of toks) {
      const trades = await cache.get<CoinTrade[]>(`swaptr:${t.mint}:${t.entry_time! - LEAD_S}:${t.entry_time!}`);
      const after = (await cache.get<CoinTrade[]>(`swaptr:${t.mint}:${t.entry_time! + 1}:${t.entry_time! + POST_S}`)) ?? null;
      if (trades) jobs.push({ r, t, trades, after });
    }
  }
  const obs: CallObs[] = [];
  let priced = 0;
  for (let i = 0; i < jobs.length; i += 6) {
    const batch = await Promise.all(
      jobs.slice(i, i + 6).map(async ({ r, t, trades, after }) => {
        const call = { caller: r.wallet, grade: r.trust?.grade ?? null, mint: t.mint, symbol: t.symbol, at: t.entry_time!, outcome: t.label ?? "?" };
        const first = observe(call, trades, null, after);
        const closes = withPrice ? await closesBefore(t.mint, first.ape) : null;
        if (closes) priced++;
        return closes ? observe(call, trades, closes, after) : first;
      }),
    );
    obs.push(...batch);
    if (withPrice && i % 120 === 0) process.stdout.write(`\r  round 0: ${obs.length}/${jobs.length} calls, ${priced} priced`);
  }
  const full = obs.filter((o) => o.moments.every(Boolean)).length;
  console.log(`\r  round 0 · observe: ${obs.length} calls, ${new Set(obs.map((o) => o.caller)).size} callers; own buy seen on ${obs.filter((o) => o.own_buy).length}, after-window on ${obs.filter((o) => o.exits).length}, all 15 moments on ${full}, priced ${priced}`);

  // Round 1, and its null twin.
  const d1 = deduce(obs);
  const nullCounts: Array<{ precedes: number; follows: number }> = [];
  for (let run = 0; run < NULL_RUNS; run++) {
    const callers = shuffle(obs.map((o) => o.caller), run + 1);
    const shuffled = obs.map((o, i) => ({ ...o, caller: callers[i], id: `${o.id}#${i}` }));
    const d = deduce(shuffled);
    nullCounts.push({ precedes: d.filter((x) => x.kind === "precedes").length, follows: d.filter((x) => x.kind === "follows").length });
  }
  const avg = (k: "precedes" | "follows") => nullCounts.reduce((a, x) => a + x[k], 0) / NULL_RUNS;
  const realP = d1.filter((x) => x.kind === "precedes"), realF = d1.filter((x) => x.kind === "follows");
  console.log(`  round 1 · deduce: ${realP.length} "precedes" claims (shuffled callers: ${avg("precedes").toFixed(1)}), ${realF.length} "follows" claims (shuffled: ${avg("follows").toFixed(1)}), across ${new Set(d1.map((d) => d.stats.caller)).size} callers`);

  // Round 2.
  const d2 = induce(obs, d1);
  const groups = d2.filter((x) => x.kind === "peer_group"), scouts = d2.filter((x) => x.kind === "scout"), conds = d2.filter((x) => x.kind === "condition");
  console.log(`  round 2 · induce: ${groups.length} peer groups, ${scouts.length} scouts, ${conds.filter((c) => c.stats.holds).length} of ${conds.length} conditions hold\n`);

  const name = (w: unknown) => `@${handle.get(String(w)) ?? String(w).slice(0, 6)}`;
  console.log("  conditions (what the lead-up looked like)");
  for (const c of conds) console.log(`    ${c.stats.holds ? "HOLDS" : "  –  "}  ${String(c.stats.contrast).padEnd(27)} ${c.claim}  p=${Number(c.stats.p).toExponential(1)}  n=${c.stats.n_a}/${c.stats.n_b}`);
  console.log("\n  peer groups");
  for (const g of groups.sort((a, b) => Number(b.stats.together) - Number(a.stats.together)).slice(0, 10)) {
    console.log(`    ${name(g.stats.caller).padEnd(16)} ${String(g.stats.role).padEnd(13)} ${g.stats.size} wallets, together on ${g.stats.together} calls: ${String(g.stats.wallets).split(",").map((w) => w.slice(0, 6)).join(" ")}`);
  }
  const roles = new Map<string, number>();
  for (const d of realP) roles.set(String(d.stats.role), (roles.get(String(d.stats.role)) ?? 0) + 1);
  console.log(`\n  roles of the ${realP.length} precedes claims: ${[...roles].sort((a, b) => b[1] - a[1]).map(([r, n]) => `${r} ${n}`).join(", ")}`);
  console.log("\n  scouts");
  for (const s of scouts.sort((a, b) => Number(b.stats.callers) - Number(a.stats.callers)).slice(0, 10)) {
    console.log(`    ${String(s.stats.wallet)}  before ${s.stats.callers} callers (${s.premises.map((p) => name(p.split(":")[2])).join(", ")}), ${s.stats.calls} calls`);
  }
  console.log("\n  strongest round-1 claims");
  for (const d of [...realP].sort((a, b) => Number(a.stats.p) - Number(b.stats.p)).slice(0, 10)) {
    console.log(`    ${name(d.stats.caller).padEnd(16)} ${String(d.stats.wallet)}  ${d.stats.k}/${d.stats.n} (elsewhere ${d.stats.elsewhere}) p=${Number(d.stats.p).toExponential(1)} · moment ~${d.stats.moment} · ${d.stats.role} (held ${d.stats.bought_then_held}, sold after ${d.stats.bought_then_sold}, sold before ${d.stats.sold_before} of ${d.stats.both_sides}) · ${d.stats.sol} SOL · ${d.stats.wins}W/${d.stats.bad}L`);
  }
  for (const f of focus) {
    const w = [...handle].find(([wal, h]) => wal === f || h === f)?.[0];
    if (!w) continue;
    console.log(`\n  ${name(w)}: every round-1 claim`);
    for (const d of d1.filter((x) => x.stats.caller === w)) console.log(`    ${d.kind.padEnd(8)} ${d.claim}  p=${Number(d.stats.p).toExponential(1)}`);
  }

  mkdirSync(path.dirname(OUT), { recursive: true });
  const slim = (o: CallObs) => ({ ...o, moments: o.moments.map((m) => (m ? { ...m, wallets: m.wallets.length } : null)) });
  const conclusions: Conclusion[] = [...d1, ...d2];
  writeFileSync(OUT, JSON.stringify({ generated_at: new Date().toISOString(), null_runs: nullCounts, conclusions, observations: obs.map(slim) }) + "\n");
  console.log(`\n  → ${OUT}`);
}

/** Deterministic Fisher-Yates (mulberry32), so a null round reproduces. */
function shuffle<T>(xs: T[], seed: number): T[] {
  const a = [...xs];
  let s = seed >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

main().catch((e) => { console.error(e); process.exit(1); });
