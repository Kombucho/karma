/**
 * Crews across coins: wallets that keep turning up together, whatever the coins did. Progressive evidence:
 *
 *   suspect  every pair in the group shared 3+ coins. Kept on file, never shown.
 *   pattern  5+ coins together, and every pair met at least RATIO× more often than chance would put them
 *            together (chance = how many coins each wallet shows up in, over all coins read). Shown.
 *   proven   a pattern where 2+ members were first funded by the same wallet (one cached lookup each). Shown.
 *
 * A wallet and a coin "meet" when the wallet is a top holder in a stored scan (coin_scans, top 50), bought the
 * launch block, sat in an identical-amount buy group, drove a move, or front-ran a call on it (wallet memory).
 * Wallets in more than BOT_COINS coins are bots or market makers, not crew members, and are dropped.
 *
 *   npm run co-crews          # → seed/co_crews.json (the weekly memory job runs it)
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { FileCache } from "../src/lib/karma/cache";
import { db } from "../src/lib/karma/db";
import { listSightings } from "../src/lib/karma/wallet-memory";
import { walletFunder } from "../src/lib/karma/engine/coin";
import { SolanaRpc } from "../src/lib/karma/sources/solana";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const OUT = path.join(process.cwd(), "seed", "co_crews.json");
const SUSPECT = 3;
const PATTERN = 5;
const RATIO = 10;
const BOT_COINS = 40;
const MAX_CREW = 20;
const INFRA = new Set(["lp_or_infra", "bonding_curve"]);

type Role = "holder" | "launch" | "group" | "move" | "front_run";

async function main() {
  const c = db();
  if (!c) throw new Error("no store");
  const meets = new Map<string, Map<string, Set<Role>>>(); // wallet → mint → roles
  const symbol = new Map<string, string | null>();
  const add = (w: string, mint: string, role: Role) => {
    const m = meets.get(w) ?? new Map<string, Set<Role>>();
    m.set(mint, (m.get(mint) ?? new Set()).add(role));
    meets.set(w, m);
  };

  // Top holders of every stored scan.
  for (let from = 0; ; from += 100) {
    const { data, error } = await c.from("coin_scans").select("mint, scan").eq("eligible", true).range(from, from + 99);
    if (error) throw new Error(error.message);
    for (const r of (data ?? []) as Array<{ mint: string; scan: { symbol?: string | null; holders?: Array<{ wallet: string; kind?: string | null }> } }>) {
      symbol.set(r.mint, r.scan?.symbol ?? null);
      for (const h of r.scan?.holders ?? []) if (!h.kind || !INFRA.has(h.kind)) add(h.wallet, r.mint, "holder");
    }
    if (!data || data.length < 100) break;
  }
  // Wallet memory: launch blocks, identical-buy groups, move drivers, front-runs.
  const ROLE: Record<string, Role> = { bundle: "launch", fast_exit: "launch", buy_cluster: "group", dip_seller: "move", pump_buyer: "move", front_run: "front_run" };
  for (const [w, list] of await listSightings()) {
    for (const s of list) {
      const role = ROLE[s.kind];
      if (!role) continue;
      add(w, s.mint, role);
      if (s.symbol && !symbol.get(s.mint)) symbol.set(s.mint, s.symbol);
    }
  }

  const coins = new Set([...meets.values()].flatMap((m) => [...m.keys()]));
  const N = coins.size;
  const bots = new Set([...meets].filter(([, m]) => m.size > BOT_COINS).map(([w]) => w));
  const active = new Map([...meets].filter(([w, m]) => m.size >= SUSPECT && !bots.has(w)));
  console.log(`${N} coins, ${meets.size} wallets, ${active.size} in ${SUSPECT}+ coins (${bots.size} bots dropped)`);

  // Pairs that shared 3+ coins, with how much more often than chance.
  const byCoin = new Map<string, string[]>();
  for (const [w, m] of active) for (const mint of m.keys()) byCoin.set(mint, [...(byCoin.get(mint) ?? []), w]);
  const shared = new Map<string, number>();
  const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  for (const ws of byCoin.values()) {
    for (let i = 0; i < ws.length; i++) for (let j = i + 1; j < ws.length; j++) shared.set(key(ws[i], ws[j]), (shared.get(key(ws[i], ws[j])) ?? 0) + 1);
  }
  const ratio = (a: string, b: string) => {
    const k = shared.get(key(a, b)) ?? 0;
    const expect = (active.get(a)!.size * active.get(b)!.size) / Math.max(N, 1);
    return expect > 0 ? k / expect : 0;
  };
  const edges = [...shared].filter(([, k]) => k >= SUSPECT).sort((a, b) => b[1] - a[1]);
  console.log(`${edges.length} pairs together on ${SUSPECT}+ coins`);

  // Crews: grow from the strongest pair, adding a wallet only if it met every member on 3+ coins (a clique).
  const used = new Set<string>();
  const crews: Array<Record<string, unknown>> = [];
  for (const [k] of edges) {
    const [a, b] = k.split("|");
    if (used.has(a) || used.has(b)) continue;
    const group = [a, b];
    const pool = [...active.keys()].filter((w) => !used.has(w) && w !== a && w !== b);
    for (const w of pool.sort((x, y) => (shared.get(key(a, y)) ?? 0) - (shared.get(key(a, x)) ?? 0))) {
      if (group.length >= MAX_CREW) break;
      if (group.every((g) => (shared.get(key(g, w)) ?? 0) >= SUSPECT)) group.push(w);
    }
    group.forEach((w) => used.add(w));
    // The coins the crew met on: those where at least half of it (and 2+) turned up.
    const need = Math.max(2, Math.ceil(group.length / 2));
    const together = [...coins]
      .map((mint) => ({ mint, symbol: symbol.get(mint) ?? null, members: group.filter((w) => active.get(w)!.has(mint)) }))
      .filter((x) => x.members.length >= need)
      .map((x) => ({ ...x, roles: [...new Set(x.members.flatMap((w) => [...active.get(w)!.get(x.mint)!]))] }));
    let minPair = Infinity, minRatio = Infinity;
    for (let i = 0; i < group.length; i++) for (let j = i + 1; j < group.length; j++) {
      minPair = Math.min(minPair, shared.get(key(group[i], group[j])) ?? 0);
      minRatio = Math.min(minRatio, ratio(group[i], group[j]));
    }
    const tier = minPair >= PATTERN && minRatio >= RATIO ? "pattern" : "suspect";
    crews.push({ wallets: group, coins: together, together: together.length, min_pair: minPair, min_ratio: Math.round(minRatio * 10) / 10, tier });
  }

  // Patterns get the funding check: 2+ members first funded by one wallet makes it proven.
  const cache = new FileCache();
  const rpc = SolanaRpc.fromEnv(cache);
  for (const crew of crews.filter((x) => x.tier === "pattern")) {
    const funders = new Map<string, string[]>();
    for (const w of crew.wallets as string[]) {
      const f = await walletFunder(rpc, w, cache).catch(() => null);
      if (f?.funder) funders.set(f.funder, [...(funders.get(f.funder) ?? []), w]);
    }
    const best = [...funders].sort((x, y) => y[1].length - x[1].length)[0];
    if (best && best[1].length >= 2) {
      crew.tier = "proven";
      crew.funder = { wallet: best[0], funded: best[1] };
    }
  }

  crews.sort((x, y) => ["proven", "pattern", "suspect"].indexOf(x.tier as string) - ["proven", "pattern", "suspect"].indexOf(y.tier as string) || (y.together as number) - (x.together as number));
  crews.forEach((x, i) => (x.id = i + 1));
  const tally = (t: string) => crews.filter((x) => x.tier === t).length;
  console.log(`crews: ${tally("proven")} proven, ${tally("pattern")} pattern, ${tally("suspect")} suspect`);
  for (const x of crews.slice(0, 8)) console.log(`  #${x.id} ${x.tier} ${(x.wallets as string[]).length} wallets · ${x.together} coins together · weakest pair ${x.min_pair} coins, ${x.min_ratio}× chance`);
  writeFileSync(OUT, JSON.stringify({
    generated_at: new Date().toISOString(),
    read: { coins: N, wallets: meets.size, active: active.size, bots: bots.size },
    bar: { suspect: SUSPECT, pattern: PATTERN, ratio: RATIO, bot_coins: BOT_COINS },
    tiers: { proven: tally("proven"), pattern: tally("pattern"), suspect: tally("suspect") },
    crews,
  }, null, 2) + "\n");
  console.log(`→ ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
