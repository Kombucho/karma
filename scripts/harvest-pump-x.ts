/**
 * X handle ↔ pump.fun wallets, from pump.fun's own profiles: the method behind dethective's KOLlector, kept fresh by us.
 *
 *   npm run harvest-pump-x                       # crawl up to PUMPX_MAX profiles (resumes), → seed/pump_x.json
 *   PUMPX_MAX=6000 PUMPX_MIN_FOLLOWERS=500 npm run harvest-pump-x
 *
 * A pump.fun profile carries the X account its owner linked through pump.fun's X sign-in (x_username) and both
 * canonical wallets (Solana + EVM). Profiles are found by walking the follow graph: start from every wallet in
 * seed/kols.json, read who each account follows (`/following/<wallet>`, which carries follower counts), and queue
 * the ones with a real audience, biggest first. KOLs follow KOLs, so the graph stays on callers, not holders.
 *
 * State lives in .cache/pump-x-crawl.json, so a run picks up where the last stopped. All requests go through
 * pumpFetch's shared ~50/min pacer.
 */

import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import https from "node:https";
import path from "node:path";
import { pumpFetch } from "../src/lib/karma/callouts";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "seed", "pump_x.json");
const STATE = path.join(ROOT, ".cache", "pump-x-crawl.json");
const MAX = Number(process.env.PUMPX_MAX ?? 1500); // profiles read this run
const MIN_FOLLOWERS = Number(process.env.PUMPX_MIN_FOLLOWERS ?? 1000);
const FOLLOW_PAGES = 4; // ×50 accounts followed, read per profile
const API = "https://frontend-api-v3.pump.fun";

interface Account {
  username: string | null;
  x_username: string | null;
  svm: string | null;
  evm: string | null;
  followers: number;
  banned: boolean;
  checked_at: string;
}

interface State {
  /** wallet → profile read (null: no pump.fun account) */
  profiles: Record<string, Account | null>;
  /** wallet → follower count as seen in someone's following list; read biggest first */
  queue: Record<string, number>;
  /** wallets whose following list was read */
  expanded: string[];
}

function load(): State {
  try {
    return JSON.parse(readFileSync(STATE, "utf8")) as State;
  } catch {
    // No crawl state (a fresh clone): start from the committed seed, so a run adds to it instead of replacing it.
    const s: State = { profiles: {}, queue: {}, expanded: [] };
    try {
      const { accounts } = JSON.parse(readFileSync(OUT, "utf8")) as { accounts: Account[] };
      for (const a of accounts) if (a.svm) s.profiles[a.svm] = a;
    } catch {}
    return s;
  }
}

function save(s: State) {
  mkdirSync(path.dirname(STATE), { recursive: true });
  writeFileSync(STATE, JSON.stringify(s));
  const accounts = Object.values(s.profiles)
    .filter((a): a is Account => !!a?.x_username && !a.banned)
    .sort((a, b) => b.followers - a.followers);
  writeFileSync(
    OUT,
    JSON.stringify({ generated_at: new Date().toISOString(), source: "pump.fun profiles (x_username, OAuth-linked)", min_followers: MIN_FOLLOWERS, accounts }, null, 1) + "\n",
  );
  return accounts.length;
}

async function profile(wallet: string): Promise<Account | null> {
  const res = await pumpFetch(`${API}/users/${wallet}`);
  if (!res?.ok) return null;
  const j = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!j) return null;
  return {
    username: (j.username as string) ?? null,
    x_username: (j.x_username as string) || null,
    svm: (j.canonical_svm_wallet as string) || (j.address as string) || null,
    evm: (j.canonical_evm_wallet as string) || null,
    followers: typeof j.followers === "number" ? j.followers : 0,
    banned: !!j.is_banned,
    checked_at: new Date().toISOString(),
  };
}

/**
 * `/following` refuses pumpFetch's full Chrome user agent and Node's fetch (403 "Client not allowed") but serves a
 * bare node:https GET, so it gets its own client, paced like the shared limiter (~50/min) with a cooldown on 429.
 */
function getJson(url: string): Promise<{ status: number; body: unknown }> {
  return new Promise((resolve) => {
    const req = https.get(url, { headers: { "User-Agent": "Mozilla/5.0" }, timeout: 15_000 }, (res) => {
      let b = "";
      res.on("data", (c) => (b += c));
      res.on("end", () => {
        let body: unknown = null;
        try { body = JSON.parse(b); } catch {}
        resolve({ status: res.statusCode ?? 0, body });
      });
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve({ status: 0, body: null }));
  });
}

/** pump.fun refuses /following ("Client not allowed", 403) since ~Oct 2026: probably needs a signed-in session now. */
let followBlocked = false;

async function followFetch(url: string): Promise<unknown> {
  for (let attempt = 0; attempt < 4; attempt++) {
    await new Promise((r) => setTimeout(r, 1200));
    const { status, body } = await getJson(url);
    if (status === 200) return body;
    if (status === 403 || status === 401) {
      followBlocked = true;
      return null;
    }
    if (status !== 0 && status !== 429 && status < 500) return null;
    await new Promise((r) => setTimeout(r, 2000 * 2 ** attempt));
  }
  return null;
}

async function following(wallet: string): Promise<Array<{ address: string; followers: number }>> {
  const out: Array<{ address: string; followers: number }> = [];
  for (let page = 0; page < FOLLOW_PAGES; page++) {
    const rows = (await followFetch(`${API}/following/${wallet}?limit=50&offset=${page * 50}`)) as Array<{ address?: string; followers?: number }> | null;
    if (!Array.isArray(rows) || !rows.length) break;
    for (const r of rows) if (r.address) out.push({ address: r.address, followers: r.followers ?? 0 });
    if (rows.length < 50) break;
  }
  return out;
}

async function main() {
  const s = load();
  const expanded = new Set(s.expanded);
  const kols = JSON.parse(readFileSync(path.join(ROOT, "seed", "kols.json"), "utf8")) as Array<{ wallet_address: string; chain?: string }>;
  // Seeds go first whatever their audience: they are the callers we already know.
  for (const k of kols) if (k.chain !== "evm" && !(k.wallet_address in s.profiles)) s.queue[k.wallet_address] ??= Number.MAX_SAFE_INTEGER;

  // Profiles older than PUMPX_STALE_DAYS go back in the queue: X links and follower counts change.
  const staleBefore = Date.now() - Number(process.env.PUMPX_STALE_DAYS ?? 30) * 86_400_000;
  for (const [w, p] of Object.entries(s.profiles))
    if (p && Date.parse(p.checked_at) < staleBefore) {
      delete s.profiles[w];
      s.queue[w] = Math.max(s.queue[w] ?? 0, p.followers);
    }

  let read = 0;
  while (read < MAX) {
    const next = Object.entries(s.queue).sort((a, b) => b[1] - a[1])[0];
    if (!next) break;
    const [wallet] = next;
    delete s.queue[wallet];
    if (!(wallet in s.profiles)) {
      s.profiles[wallet] = await profile(wallet);
      read++;
    }
    const p = s.profiles[wallet];
    if (p && !p.banned && !expanded.has(wallet) && !followBlocked) {
      const fs = await following(wallet);
      for (const f of fs) {
        if (f.followers >= MIN_FOLLOWERS && !(f.address in s.profiles)) s.queue[f.address] = Math.max(s.queue[f.address] ?? 0, f.followers);
      }
      // A refused read isn't an empty follow list: leave the wallet to expand once pump.fun answers again.
      if (followBlocked) console.log("  pump.fun refuses /following (403): profiles still refresh, the graph doesn't grow until it answers again");
      else {
        expanded.add(wallet);
        s.expanded = [...expanded];
      }
    }
    if (read % 50 === 0) {
      const n = save(s);
      console.log(`  ${read}/${MAX} read · ${n} with X · ${Object.keys(s.queue).length} queued`);
    }
  }
  const n = save(s);
  console.log(`\n  → seed/pump_x.json: ${n} pump.fun accounts with a linked X handle (${Object.keys(s.queue).length} still queued)\n`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
