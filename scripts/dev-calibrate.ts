/**
 * Dev Karma, step 1: measure how pump.fun devs actually treat their buyers, to set the dev priors.
 *
 *   npm run dev-calibrate                 # sample devs, write seed/dev_sample.json + the dump-axis prior
 *   (the bundled-launch axis is calibrated separately, from launch checks on the same devs)
 *
 * Sample: creators of the newest pump.fun launches (most devs) + creators of the biggest graduated coins (the
 * ones that shipped), so the prior isn't drawn from failures alone. Per dev, every launch pump.fun lists, and
 * the dev's own position on each (user-positions): bought how much, holds how much, in profit or not.
 *
 * A launch is SETTLED once it's a day old. A settled launch is a DEV DUMP when the dev bought, sold ≥80% of
 * that bag in profit, and the coin is now ≥80% under its all-time high: the dev took the exit buyers paid for.
 * Priors by method of moments across devs with ≥3 settled bought launches: p = pooled rate,
 * tau² = Var(observed rate) − mean(p(1−p)/n).
 *
 * pump.fun bans an IP around a thousand requests an hour, so this paces at ~4s per request.
 */

import { readFile, writeFile } from "node:fs/promises";
import { pumpFunBoard } from "../src/lib/karma/sources/pumpfun";
import path from "node:path";
import { classifyLaunch } from "../src/lib/karma/dev-karma";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const OUT = path.join(process.cwd(), "seed", "dev_sample.json");
const H = {
  "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36",
  Origin: "https://pump.fun",
  Referer: "https://pump.fun/",
};
const PACE_MS = 4000;
const MAX_DEVS = 200;
const DAY_MS = 86_400_000;

let last = 0;
async function pump<T>(url: string): Promise<T | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = last + PACE_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    const res = await fetch(url, { headers: H, signal: AbortSignal.timeout(15_000) }).catch(() => null);
    if (res?.ok) return (await res.json()) as T;
    if (res && res.status !== 429 && res.status < 500) return null;
    await new Promise((r) => setTimeout(r, 30_000 * (attempt + 1))); // Cloudflare cool-off
  }
  return null;
}

interface Coin { mint: string; creator: string; created_timestamp: number; complete: boolean; usd_market_cap: number | null; ath_market_cap: number | null }
interface Pos { coinMint: string; isExited: boolean; amountHeld: number; amountBought: number; pnlUsd: number | null; realizedPnlUsd: number | null }

type DevLaunch = ReturnType<typeof classifyLaunch>;

export interface DevRecord { wallet: string; source: string; launches: number; capped: boolean; detail: DevLaunch[] }

async function sampleDevs(): Promise<Map<string, string>> {
  const devs = new Map<string, string>();
  const add = (coins: Coin[] | null, source: string) => {
    for (const c of coins ?? []) if (c.creator && !devs.has(c.creator)) devs.set(c.creator, source);
  };
  // pump.fun's own boards (its /coins?sort= list is challenge-gated since Oct 2026). The new board is ~5 minutes of
  // launches, so a bigger "new" sample means polling it over time; graduated devs are the ones who shipped.
  const asCoins = (xs: Awaited<ReturnType<typeof pumpFunBoard>>) => xs.map((c) => ({ mint: c.mint, creator: c.creator ?? undefined }) as Coin);
  add(asCoins(await pumpFunBoard("new", (u) => fetch(u, { headers: H, signal: AbortSignal.timeout(15_000) }).catch(() => null))), "new");
  add(asCoins(await pumpFunBoard("graduated", (u) => fetch(u, { headers: H, signal: AbortSignal.timeout(15_000) }).catch(() => null))), "graduated");
  return new Map([...devs].slice(0, MAX_DEVS));
}

async function devRecord(wallet: string, source: string, now: number): Promise<DevRecord | null> {
  // coins-v2/user-created-coins: 50 per page, up to 250 (pump.fun's cap), unordered.
  const coins: Coin[] = [];
  for (let page = 0; page < 5; page++) {
    const batch = await pump<{ coins?: Coin[] }>(`https://frontend-api-v3.pump.fun/coins-v2/user-created-coins/${wallet}?offset=${page * 50}&limit=50`);
    if (!batch?.coins) {
      if (page === 0) return null;
      break;
    }
    coins.push(...batch.coins);
    if (batch.coins.length < 50) break;
  }
  const pos = new Map<string, Pos>();
  const settled = coins.filter((c) => now - c.created_timestamp >= DAY_MS);
  for (let i = 0; i < settled.length; i += 40) {
    const qs = settled.slice(i, i + 40).map((c) => `mints=${c.mint}`).join("&");
    const r = await pump<{ positions?: Pos[] }>(`https://frontend-api-v3.pump.fun/user-positions/${wallet}?${qs}&updatesLimit=0`);
    for (const p of r?.positions ?? []) pos.set(p.coinMint, p);
  }
  return { wallet, source, launches: coins.length, capped: coins.length >= 350, detail: coins.map((c) => classifyLaunch(c, pos.get(c.mint), now)) };
}

function prior(records: DevRecord[]) {
  const rows = records
    .map((r) => {
      const n = r.detail.filter((d) => d.settled && d.dev_bought).length;
      return { n, k: r.detail.filter((d) => d.dumped).length };
    })
    .filter((x) => x.n >= 3);
  const N = rows.reduce((a, x) => a + x.n, 0);
  const K = rows.reduce((a, x) => a + x.k, 0);
  const p = N ? K / N : 0;
  const rates = rows.map((x) => x.k / x.n);
  const mean = rates.reduce((a, x) => a + x, 0) / Math.max(rates.length, 1);
  const variance = rates.reduce((a, x) => a + (x - mean) ** 2, 0) / Math.max(rates.length - 1, 1);
  const noise = rows.reduce((a, x) => a + (p * (1 - p)) / x.n, 0) / Math.max(rows.length, 1);
  const tau = Math.sqrt(Math.max(0, variance - noise));
  return { devs: rows.length, launches: N, dumps: K, p: +p.toFixed(3), tau: +tau.toFixed(3) };
}

async function main() {
  const now = Date.now();
  const existing = await readFile(OUT, "utf8").then((s) => JSON.parse(s) as { devs: DevRecord[] }, () => ({ devs: [] as DevRecord[] }));
  // Records from before the 70-per-page fix stopped at exactly 70: re-read those.
  const have = new Map(existing.devs.filter((d) => d.launches !== 70).map((d) => [d.wallet, d]));

  console.log("sampling devs…");
  const devs = await sampleDevs();
  console.log(`  ${devs.size} devs (${[...devs.values()].filter((s) => s === "new").length} from new launches)`);

  let i = 0;
  for (const [wallet, source] of devs) {
    i++;
    if (have.has(wallet)) continue;
    const rec = await devRecord(wallet, source, now);
    if (!rec) continue;
    have.set(wallet, rec);
    const s = rec.detail.filter((d) => d.settled);
    console.log(`  [${i}/${devs.size}] ${wallet.slice(0, 8)} ${source.padEnd(9)} launches ${rec.launches}${rec.capped ? "+" : ""} settled ${s.length} grad ${s.filter((d) => d.graduated).length} dumps ${s.filter((d) => d.dumped).length}`);
    if (i % 10 === 0) await writeFile(OUT, JSON.stringify({ devs: [...have.values()] }, null, 2));
  }

  const records = [...have.values()];
  const dump = prior(records);
  const settledAll = records.flatMap((r) => r.detail.filter((d) => d.settled));
  const grad = settledAll.length ? settledAll.filter((d) => d.graduated).length / settledAll.length : 0;
  const out = { generated_at: new Date().toISOString(), dump_prior: dump, graduation_rate: +grad.toFixed(3), devs: records };
  await writeFile(OUT, JSON.stringify(out, null, 2));
  console.log(`\n  dump prior: p=${dump.p} tau=${dump.tau} (${dump.devs} devs, ${dump.launches} settled bought launches, ${dump.dumps} dumps)`);
  console.log(`  graduation rate across ${settledAll.length} settled launches: ${(grad * 100).toFixed(1)}%`);
  console.log(`  → ${OUT}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
