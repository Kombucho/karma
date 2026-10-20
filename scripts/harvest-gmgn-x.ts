/**
 * X handle ↔ wallet links from GMGN's official OpenAPI (openapi.gmgn.ai, key from gmgn.ai/ai), the replacement for
 * pump.fun's follow-graph crawl once pump.fun started refusing /following (Oct 2026).
 *
 *   npm run harvest-gmgn-x                  # up to GMGNX_MAX wallets (default 400), resumes, → seed/gmgn_x.json
 *   GMGNX_MAX=2000 npm run harvest-gmgn-x
 *
 * Two sources, both read-only:
 *   1. /v1/user/wallet_stats per wallet we care about (graded callers, the seed's KOLs, wallets in the lead-up rounds):
 *      GMGN's `common.twitter_username` with `twitter_bind` true, i.e. the owner bound that X account to the wallet
 *      on GMGN themselves. Unbound guesses are not kept.
 *   2. /v1/user/kol: GMGN's live KOL trade feed, each trade's maker with its X account; new KOL wallets join the queue.
 *
 * One wallet per wallet_stats call, one call every 2 s (GMGN bans the IP after repeated limit hits); the first refusal ends the run. State in .cache/gmgn-x.json, so a run
 * picks up where the last stopped and re-reads a wallet after GMGNX_STALE_DAYS.
 */
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const ROOT = process.cwd();
const OUT = path.join(ROOT, "seed", "gmgn_x.json");
const STATE = path.join(ROOT, ".cache", "gmgn-x.json");
const HOST = "https://openapi.gmgn.ai";
const KEY = process.env.GMGN_API_KEY ?? "";
const MAX = Number(process.env.GMGNX_MAX ?? 400);
const STALE_MS = Number(process.env.GMGNX_STALE_DAYS ?? 30) * 86_400_000;

interface Link { x: string; name: string | null; fans: number | null; checked_at: string }
interface State { wallets: Record<string, (Link & { bound: true }) | { bound: false; checked_at: string }> }

function load(): State {
  try { return JSON.parse(readFileSync(STATE, "utf8")) as State; } catch { return { wallets: {} }; }
}
function save(s: State): number {
  mkdirSync(path.dirname(STATE), { recursive: true });
  writeFileSync(STATE, JSON.stringify(s));
  const links: Record<string, Link> = {};
  for (const [w, v] of Object.entries(s.wallets)) if (v.bound) links[w] = { x: v.x, name: v.name, fans: v.fans, checked_at: v.checked_at };
  writeFileSync(OUT, JSON.stringify({ generated_at: new Date().toISOString(), source: "GMGN OpenAPI (twitter_bind)", links }, null, 1) + "\n");
  return Object.keys(links).length;
}

/** GMGN bans the IP for a while after repeated limit hits (20 Oct 2026: "IP is temporarily banned"). Go slow, stop on the first refusal. */
const MIN_INTERVAL_MS = Number(process.env.GMGN_MIN_INTERVAL_MS ?? 2000);
let lastAt = 0;
let refused: string | null = null;

/** GET with GMGN's auth (X-APIKEY + timestamp + client_id), one call per MIN_INTERVAL_MS. Null on any failure; a rate
 *  refusal sets `refused` and every later call returns null at once, so the run ends instead of digging the ban deeper. */
async function gmgn<T>(sub: string, query: Record<string, string>): Promise<T | null> {
  if (refused) return null;
  const wait = lastAt + MIN_INTERVAL_MS - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastAt = Date.now();
  const q = new URLSearchParams({ ...query, timestamp: String(Math.floor(Date.now() / 1000)), client_id: randomUUID() });
  const res = await fetch(`${HOST}${sub}?${q}`, { headers: { "X-APIKEY": KEY, "User-Agent": "karma-harvest/1" }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
  if (!res) return null;
  const j = (await res.json().catch(() => null)) as { code?: number; message?: string; data?: T } | null;
  if (res.status === 429 || j?.code === 429) {
    refused = j?.message ?? "rate limited";
    return null;
  }
  return res.ok && j?.code === 0 ? (j.data ?? null) : null;
}

/** Wallets worth naming: graded callers, the seed's KOLs, and the wallets the lead-up rounds tied to callers. */
function targets(): string[] {
  const out = new Set<string>();
  for (const f of readdirSync(path.join(ROOT, "validation"))) {
    if (!f.endsWith(".json")) continue;
    try { out.add(JSON.parse(readFileSync(path.join(ROOT, "validation", f), "utf8")).wallet); } catch {}
  }
  try {
    for (const k of JSON.parse(readFileSync(path.join(ROOT, "seed", "kols.json"), "utf8")) as Array<{ wallet_address: string; chain?: string }>)
      if (k.chain !== "evm") out.add(k.wallet_address);
  } catch {}
  const lead = path.join(ROOT, "data", "lead-up.json");
  if (existsSync(lead)) {
    try {
      for (const c of JSON.parse(readFileSync(lead, "utf8")).conclusions as Array<{ kind: string; stats: Record<string, unknown> }>)
        if (c.kind === "precedes" || c.kind === "follows") out.add(String(c.stats.wallet));
    } catch {}
  }
  return [...out].filter((w) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(w));
}

async function main() {
  if (!KEY) throw new Error("GMGN_API_KEY is not set (apply at https://gmgn.ai/ai)");
  const s = load();
  // 1. The KOL feed: whoever GMGN shows trading as a KOL right now, with the X account it shows for them.
  const feed = await gmgn<{ list?: Array<{ maker: string; maker_info?: { twitter_username?: string; twitter_name?: string } }> }>("/v1/user/kol", { chain: "sol", limit: "200" });
  const fromFeed = new Set<string>();
  for (const t of feed?.list ?? []) if (t.maker) fromFeed.add(t.maker);
  console.log(`  KOL feed: ${feed?.list?.length ?? 0} trades, ${fromFeed.size} wallets`);

  // 2. Per wallet: the X account bound on GMGN. Feed wallets first (fresh KOLs), then targets never read or gone stale.
  const fresh = (w: string) => s.wallets[w] && Date.now() - Date.parse(s.wallets[w].checked_at) < STALE_MS;
  const queue = [...new Set([...fromFeed, ...targets()])].filter((w) => !fresh(w)).slice(0, MAX);
  let read = 0, bound = 0;
  for (const w of queue) {
    const d = await gmgn<{ common?: { twitter_username?: string; twitter_name?: string; twitter_bind?: boolean; twitter_fans_num?: number } }>("/v1/user/wallet_stats", { chain: "sol", wallet_address: w, period: "7d" });
    if (refused) break;
    if (!d) continue; // failed: stays in the queue for the next run
    const c = d.common ?? {};
    const now = new Date().toISOString();
    s.wallets[w] = c.twitter_bind && c.twitter_username
      ? { bound: true, x: c.twitter_username, name: c.twitter_name ?? null, fans: c.twitter_fans_num ?? null, checked_at: now }
      : { bound: false, checked_at: now };
    if (s.wallets[w].bound) bound++;
    if (++read % 50 === 0) console.log(`  ${read}/${queue.length} read, ${bound} with a bound X · ${save(s)} links on file`);
  }
  if (refused) console.log(`  GMGN refused (${refused}): stopped early, the rest waits for the next run`);
  console.log(`\n  → seed/gmgn_x.json: ${save(s)} wallets with an X account bound on GMGN (${read} read this run, ${bound} bound)\n`);
}

main().catch((e) => { console.error(e); process.exit(1); });
