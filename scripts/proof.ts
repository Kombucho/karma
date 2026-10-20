/**
 * Build the proof page's data: only cases that clear the evidence bar, each piece linked to its transaction.
 *
 *   npm run proof          # wallet memory + seed/side_wallets.json → seed/proof.json
 *
 * CREWS: wallets that bought the creation block of the same launches together. A pair that shares ≥ CREW_MIN
 * launches is linked; linked wallets form a crew. One wallet in many launches is often a public sniper bot; the
 * same wallets arriving TOGETHER, launch after launch, is a crew that travels.
 * SIDE WALLETS: a caller's other hands (src/lib/karma/side-wallets.ts). Shown when proven (funded by the caller,
 * or a transaction both wallets signed) or when the pattern holds on 10+ calls over 2+ weeks (side-wallets.ts tierOf).
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { FileCache } from "../src/lib/karma/cache";
import { SolanaRpc } from "../src/lib/karma/sources/solana";
import { SCORING } from "../src/lib/karma/scoring.config";
import { pumpFetch } from "../src/lib/karma/callouts";
import { listSightings, type Sighting } from "../src/lib/karma/wallet-memory";
import { PATTERN_HITS, tierOf, type SideWalletCandidate } from "../src/lib/karma/side-wallets";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const OUT = path.join(process.cwd(), "seed", "proof.json");
const CREW_MIN = 3;
/** A crew cashes out: fully out within seconds on at least half its creation-block buys. Wallets that co-occur
 *  but hold are sniper bots hitting the same launches, not a crew dumping on anyone. */
const CREW_FAST_EXIT = 0.5;
/** Average share of supply the crew takes per launch. Dust buys can't move a price, so they're no crew. */
const CREW_MIN_PCT = 3;
const SIDE_MIN = PATTERN_HITS;
/** A purse: one wallet first-funded creation-block buyers on at least this many launches… */
const PURSE_MIN = 3;
/** …through at least this many different wallets (one wallet buying many launches is a repeat buyer, not a purse). */
const PURSE_MIN_WALLETS = 3;
/** Exchanges, bridges and other public services fund strangers by the thousand: never a purse. */
const SERVICES = new Set<string>(
  (() => {
    try {
      return (JSON.parse(readFileSync(path.join(process.cwd(), "seed", "cex_funders.json"), "utf8")).funders as Array<{ address: string }>).map((f) => f.address);
    } catch {
      return [];
    }
  })(),
);
const cache = new FileCache();

/** The coin's ticker and name, from pump.fun's record (cached; "" = looked up, none). */
async function coinOf(mint: string): Promise<{ symbol: string | null; name: string | null }> {
  const key = `pump_coin_name:${mint}`;
  const hit = await cache.get<{ symbol: string | null; name: string | null }>(key);
  if (hit) return hit;
  const res = await pumpFetch(`https://frontend-api-v3.pump.fun/coins-v2/${mint}`).catch(() => null);
  const j = res?.ok ? ((await res.json().catch(() => null)) as { symbol?: string; name?: string } | null) : null;
  const out = { symbol: j?.symbol ?? null, name: j?.name ?? null };
  if (res?.ok) await cache.set(key, out);
  return out;
}

async function crews() {
  const all = await listSightings();
  const launchesOf = new Map<string, Map<string, Sighting>>();
  for (const [w, list] of all) {
    const m = new Map<string, Sighting>();
    for (const s of list) if (s.kind === "bundle" || s.kind === "fast_exit") m.set(s.mint, s);
    if (m.size >= CREW_MIN) launchesOf.set(w, m);
  }
  // Link pairs that share ≥ CREW_MIN launches; crews are the connected groups.
  const wallets = [...launchesOf.keys()];
  const parent = new Map(wallets.map((w) => [w, w]));
  const find = (w: string): string => (parent.get(w) === w ? w : (parent.set(w, find(parent.get(w)!)), parent.get(w)!));
  for (let i = 0; i < wallets.length; i++) {
    for (let j = i + 1; j < wallets.length; j++) {
      const a = launchesOf.get(wallets[i])!, b = launchesOf.get(wallets[j])!;
      let shared = 0;
      for (const m of a.keys()) if (b.has(m)) shared++;
      if (shared >= CREW_MIN) parent.set(find(wallets[i]), find(wallets[j]));
    }
  }
  const groups = new Map<string, string[]>();
  for (const w of wallets) groups.set(find(w), [...(groups.get(find(w)) ?? []), w]);

  const out = [];
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    // The launches this crew worked: any launch at least two of its members bought together.
    const count = new Map<string, number>();
    for (const w of members) for (const m of launchesOf.get(w)!.keys()) count.set(m, (count.get(m) ?? 0) + 1);
    const together = [...count].filter(([, n]) => n >= 2).map(([m]) => m);
    if (together.length < CREW_MIN) continue;
    const launches = [];
    for (const mint of together) {
      const rows = members.flatMap((w) => {
        const s = launchesOf.get(w)!.get(mint);
        return s ? [{ wallet: w, pct: s.pct ?? null, exited_s: s.exited_s ?? null, sig: s.sig ?? null }] : [];
      });
      const any = members.map((w) => launchesOf.get(w)!.get(mint)).find(Boolean)!;
      launches.push({ mint, ...(await coinOf(mint)), at: any.at, slot: any.slot ?? null, dev: any.with ?? null, wallets: rows });
    }
    launches.sort((a, b) => b.at - a.at);
    const devs = new Set(launches.map((l) => l.dev).filter(Boolean)).size;
    const fast = launches.reduce((a, l) => a + l.wallets.filter((w) => w.exited_s !== null).length, 0);
    const slots = launches.reduce((a, l) => a + l.wallets.length, 0);
    const share = slots ? fast / slots : 0;
    const avgPct = launches.reduce((a, l) => a + l.wallets.reduce((b, w) => b + (w.pct ?? 0), 0), 0) / launches.length;
    if (share < CREW_FAST_EXIT || avgPct < CREW_MIN_PCT) continue;
    // Devs who are themselves crew members: the crew takes turns launching and buying each other's blocks.
    const memberSet = new Set(members);
    const devsInCrew = [...new Set(launches.map((l) => l.dev).filter((d): d is string => !!d && memberSet.has(d)))];
    out.push({ wallets: members, launches, devs, devs_in_crew: devsInCrew, avg_pct: avgPct, fast_exit_share: share });
  }
  return out.sort((a, b) => b.launches.length - a.launches.length || b.wallets.length - a.wallets.length);
}

/**
 * A purse seeds a handful of wallets and goes quiet. An exchange or service either sits on a fortune or trades
 * around the clock (a full 1,000-signature page inside serviceSpanHours). Either one rules a funder out.
 */
async function isService(rpc: SolanaRpc, funder: string): Promise<boolean> {
  const [bal, sigs] = await Promise.all([rpc.getBalance(funder).catch(() => null), rpc.getSignatures(funder, undefined, 1000).catch(() => [])]);
  if (bal !== null && bal >= SCORING.coin.exchangeFunderMinBalanceSol) return true;
  const span = sigs.length >= 1000 ? ((sigs[0].blockTime ?? 0) - (sigs.at(-1)?.blockTime ?? 0)) / 3600 : null;
  return span !== null && span <= SCORING.coin.serviceSpanHours;
}

/** Fresh-wallet bundles: the buyers are new each launch, the wallet that funded them isn't. */
async function purses() {
  const rpc = SolanaRpc.fromEnv(cache);
  const all = await listSightings();
  const out = [];
  for (const [funder, list] of all) {
    if (SERVICES.has(funder)) continue;
    const seeded = list.filter((s) => s.kind === "seeded");
    if (new Set(seeded.map((s) => s.with)).size < PURSE_MIN_WALLETS) continue;
    const byMint = new Map<string, Sighting[]>();
    for (const s of seeded) byMint.set(s.mint, [...(byMint.get(s.mint) ?? []), s]);
    if (byMint.size < PURSE_MIN) continue;
    if (await isService(rpc, funder)) {
      console.log(`    ${funder.slice(0, 8)} dropped: exchange or service`);
      continue;
    }
    const launches = [];
    for (const [mint, ss] of byMint) {
      launches.push({ mint, ...(await coinOf(mint)), at: ss[0].at, slot: ss[0].slot ?? null, buyers: ss.map((x) => ({ wallet: x.with ?? "", sol: x.sol ?? null })) });
    }
    launches.sort((a, b) => b.at - a.at);
    out.push({ funder, launches, wallets_seeded: new Set(seeded.map((s) => s.with)).size });
  }
  return out.sort((a, b) => b.launches.length - a.launches.length || b.wallets_seeded - a.wallets_seeded);
}

function sideWallets() {
  let file: { callers: Array<{ caller: string; handle: string | null; followers: number | null; grade: string | null; calls_read: number; candidates: SideWalletCandidate[]; crews?: string[][] }> };
  try {
    file = JSON.parse(readFileSync(path.join(process.cwd(), "seed", "side_wallets.json"), "utf8"));
  } catch {
    return [];
  }
  return file.callers
    // Published only past the pattern bar (10+ calls over 2+ weeks), proven or not; "seen" stays in memory.
    .map((c) => ({ ...c, candidates: c.candidates.map((x) => ({ ...x, tier: tierOf(x) })).filter((x) => x.tier !== "seen") }))
    .filter((c) => c.candidates.length)
    .sort((a, b) => Number(b.candidates.some((x) => x.proof.kind)) - Number(a.candidates.some((x) => x.proof.kind)) || (b.followers ?? 0) - (a.followers ?? 0));
}

/** Memory only grows, so a rebuild that loses most of the published crews means a bad read, not good news. */
function guardShrink(crewsNow: number) {
  let before = 0;
  try {
    before = (JSON.parse(readFileSync(OUT, "utf8")) as { crews: unknown[] }).crews.length;
  } catch {}
  if (before >= 5 && crewsNow < before / 2 && process.env.PROOF_FORCE !== "1") {
    throw new Error(`proof: crews fell ${before} → ${crewsNow}; not overwriting ${OUT} (PROOF_FORCE=1 if that's real)`);
  }
}

async function main() {
  const c = await crews();
  guardShrink(c.length);
  const s = sideWallets();
  const pu = await purses();
  writeFileSync(OUT, JSON.stringify({ generated_at: new Date().toISOString(), thresholds: { crew_min_launches: CREW_MIN, crew_fast_exit: CREW_FAST_EXIT, crew_min_pct: CREW_MIN_PCT, purse_min_launches: PURSE_MIN, side_min_calls: SIDE_MIN }, crews: c, purses: pu, side_wallets: s }, null, 2) + "\n");
  console.log(`  ${c.length} crews (${c.reduce((a, x) => a + x.wallets.length, 0)} wallets), ${pu.length} purses, ${s.length} callers with side wallets → ${OUT}`);
  for (const x of c.slice(0, 8)) console.log(`    crew of ${x.wallets.length}: ${x.launches.length} launches together, ${x.devs} devs, ${Math.round(x.fast_exit_share * 100)}% fast exits`);
}

main().catch((e) => { console.error(e); process.exit(1); });
