/**
 * Find crypto callers on X, then their wallets from proof we control. → seed/x_callers.json
 *
 *   npm run harvest-x                    # search, profile, find wallets (caps below), write seed/x_callers.json
 *   npm run harvest-x -- --promote       # also add the proven wallets to seed/kols.json, ready for score-callouts --new
 *   npm run harvest-x -- --import out.json --promote   # no X calls: take another scanner's output (same shape as
 *                                        # seed/x_callers.json), check every address and proof URL, merge, promote
 *
 * 1. Handles: X recent search (x-cli) for posts that call a Solana coin (pump.fun / dexscreener / gmgn / axiom links,
 *    or "CA:" with a mint). Authors are ranked by distinct coins called; auto-posters (the same post with only the
 *    coin swapped) and accounts under X_MIN_FOLLOWERS are dropped. Handles already in seed/kols.json are skipped.
 * 2. Wallets, strongest proof first:
 *    - tweet:        the account posted the wallet itself (a `from:` search for solscan/gmgn/kolscan/pump profile
 *                    links or "my wallet"), as seed/kols.json's first-party entries are sourced
 *    - bio:          a wallet address or wallet link in the X bio
 *    - pump_profile: a pump.fun account whose owner linked this X handle (seed/pump_x.json, scripts/harvest-pump-x.ts)
 *    - kollector:    dethective's KOLlector index (seed/kollector.json), a cross-check, never the only proof promoted
 *
 * Every X call is capped and counted (X bills reads); the summary prints what the run spent.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const OUT = path.join(ROOT, "seed", "x_callers.json");
const KOLS = path.join(ROOT, "seed", "kols.json");
const PROMOTE = process.argv.includes("--promote");
const IMPORT = process.argv.includes("--import") ? process.argv[process.argv.indexOf("--import") + 1] : null;
const POSTS_PER_QUERY = Number(process.env.X_POSTS_PER_QUERY ?? 100);
const MAX_PROFILES = Number(process.env.X_MAX_PROFILES ?? 120);
const MAX_WALLET_SEARCHES = Number(process.env.X_MAX_WALLET_SEARCHES ?? 120);
const MIN_FOLLOWERS = Number(process.env.X_MIN_FOLLOWERS ?? 1000);
const MIN_COINS = Number(process.env.X_MIN_COINS ?? 2);

// `url:` matches the expanded link, so a post that only shows a t.co still counts.
const QUERIES = [
  'url:"pump.fun/coin" -is:retweet -is:reply',
  'url:"dexscreener.com/solana" -is:retweet -is:reply',
  'url:"gmgn.ai/sol/token" -is:retweet -is:reply',
  'url:"axiom.trade" -is:retweet -is:reply',
  '("CA:" OR "ca:") pump -is:retweet -is:reply',
];

const B58 = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;
const WALLET_LINK = /(?:solscan\.io\/account|gmgn\.ai\/sol\/address|kolscan\.io\/account|pump\.fun\/profile|app\.cielo\.finance\/profile)\/(?:[A-Za-z0-9]+_)?([1-9A-HJ-NP-Za-km-z]{32,44})/g;
const COIN_LINK = /(?:pump\.fun\/coin|dexscreener\.com\/solana|gmgn\.ai\/sol\/token|axiom\.trade\/(?:meme|t))\/(?:[A-Za-z0-9]+_)?([1-9A-HJ-NP-Za-km-z]{32,44})/g;

interface Tweet { id: string; author_id: string; text: string; entities?: { urls?: Array<{ expanded_url?: string }> } }
interface XUser { id: string; username: string; name?: string; description?: string; profile_image_url?: string; public_metrics?: { followers_count?: number } }
interface Proof { address: string; proof: "tweet" | "bio" | "pump_profile" | "kolscan" | "cielo" | "gmgn" | "kollector"; source_url: string; quote?: string }
interface Caller { handle: string; name: string | null; followers: number; coins: number; sample_url: string; avatar_url: string | null; wallets: Proof[] }

const spent = { searches: 0, posts: 0, profiles: 0 };

/** One x-cli call, cached 6h under .cache/x so a rerun after a crash or a filter tweak doesn't pay X again. */
function x(args: string[]): any {
  const file = path.join(ROOT, ".cache", "x", createHash("sha1").update(args.join("\0")).digest("hex") + ".json");
  try {
    if (Date.now() - statSync(file).mtimeMs < 6 * 3600_000) return JSON.parse(readFileSync(file, "utf8"));
  } catch {}
  try {
    const out = execFileSync("x-cli", ["-j", "-v", ...args], { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "pipe"] });
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, out);
    return JSON.parse(out);
  } catch (e) {
    const err = String((e as { stderr?: string }).stderr ?? e);
    // Out of credits or rate-limited: every later call fails too, and a silent null would read as "no followers".
    if (/HTTP 40[23]|HTTP 429|credits/i.test(err)) throw new Error(`X API refused: ${err.split("\n").filter(Boolean).pop()}`);
    return null; // a missing user or an empty search
  }
}

function search(q: string, max: number): { tweets: Tweet[]; users: XUser[] } {
  const d = x(["tweet", "search", q, "--max", String(max), "--all-pages"]);
  spent.searches++;
  const tweets: Tweet[] = d?.data ?? [];
  spent.posts += tweets.length;
  return { tweets, users: d?.includes?.users ?? [] };
}

const textOf = (t: Tweet) => [t.text, ...(t.entities?.urls ?? []).map((u) => u.expanded_url ?? "")].join(" ");
const matches = (re: RegExp, s: string) => [...s.matchAll(re)].map((m) => m[1] ?? m[0]);

/** Coins a post calls: linked mints, or a raw mint next to "CA". */
function coinsIn(t: Tweet): string[] {
  const s = textOf(t);
  const linked = matches(COIN_LINK, s);
  const raw = /\bca\b\s*[:=]?/i.test(s) ? matches(B58, s) : [];
  return [...new Set([...linked, ...raw])];
}

/** The post with coins, links, $tickers and numbers removed: auto-posters repeat this exactly. */
const template = (t: Tweet) => t.text.replace(/https?:\/\/\S+/g, "").replace(B58, "").replace(/\$\w+/g, "").replace(/\d+/g, "").trim().toLowerCase();

/** First person: the account is talking about its own wallet, not a dev's or a whale's it's tracking. */
const MINE = /\bmy\s+(?:main\s+|public\s+|trading\s+|only\s+|sol\s+)?(?:wallet|addy|address|bag)s?\b|\bcopy\s*trade\s+me\b|\bcopy\s+my\b|\bwallet\s+in\s+(?:my\s+)?bio\b/i;
const NOT_MINE = /\b(?:dev|deployer|insider|whale|smart money|tracked|tracking|alpha wallet|cabal|bundle)/i;

/** Accounts that relay other people's coins or wallets: scanners, bots, alert feeds. */
const RELAY = /scan|bot\b|bot_|alert|signal|tracker|monitor|sniper|feed|radar|detector|kols?\b|whale/i;

function walletsIn(s: string, firstPerson: boolean): string[] {
  if (firstPerson && (!MINE.test(s) || NOT_MINE.test(s))) return [];
  const linked = matches(WALLET_LINK, s);
  const raw = matches(B58, s).filter((a) => !a.endsWith("pump"));
  return [...new Set([...linked, ...raw])];
}

function loadJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(readFileSync(path.join(ROOT, "seed", file), "utf8")) as T;
  } catch {
    return fallback;
  }
}

const PROOFS = new Set(["tweet", "bio", "pump_profile", "kolscan", "cielo", "gmgn"]);
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Another scanner's output, checked before it touches the seed: a wallet stays only with a known proof type, a
 * full base58 address that isn't a pump.fun mint, and an http(s) source URL. A caller without one keeps an empty list.
 */
function importCallers(file: string, known: Set<string>): Caller[] {
  const raw = JSON.parse(readFileSync(file, "utf8")) as { callers?: Array<Partial<Caller> & { wallets?: Proof[] }> };
  const out: Caller[] = [];
  let dropped = 0;
  for (const c of raw.callers ?? []) {
    const handle = (c.handle ?? "").replace(/^@/, "").trim();
    if (!/^[A-Za-z0-9_]{1,15}$/.test(handle) || known.has(handle.toLowerCase())) continue;
    const wallets = (c.wallets ?? []).filter((w) => {
      const ok = PROOFS.has(w.proof) && ADDRESS.test(w.address ?? "") && !w.address.endsWith("pump") && /^https?:\/\//.test(w.source_url ?? "");
      if (!ok) dropped++;
      return ok;
    });
    out.push({ ...c, handle, name: c.name ?? null, followers: Number(c.followers ?? 0), coins: Number(c.coins ?? 0), sample_url: c.sample_url ?? "", avatar_url: c.avatar_url ?? null, wallets } as Caller);
  }
  console.log(`  imported ${out.length} callers from ${file} (${out.filter((c) => c.wallets.length).length} with a wallet, ${dropped} wallets failed the checks)`);
  return out;
}

function main() {
  const kols = JSON.parse(readFileSync(KOLS, "utf8")) as Array<{ handle: string; wallet_address: string }>;
  const known = new Set(kols.flatMap((k) => (k.handle ? [k.handle.toLowerCase()] : [])));
  const knownWallets = new Set(kols.map((k) => k.wallet_address));

  const callers: Caller[] = IMPORT ? importCallers(IMPORT, known) : discover(known);
  finish(callers, kols, known, knownWallets);
}

function discover(known: Set<string>): Caller[] {
  // 1. Handles
  const byAuthor = new Map<string, { user?: XUser; coins: Set<string>; templates: string[]; sample: string }>();
  const users = new Map<string, XUser>();
  for (const q of QUERIES) {
    const { tweets, users: us } = search(q, POSTS_PER_QUERY);
    for (const u of us) users.set(u.id, u);
    for (const t of tweets) {
      const coins = coinsIn(t);
      if (!coins.length) continue;
      const a = byAuthor.get(t.author_id) ?? { coins: new Set(), templates: [], sample: t.id };
      coins.forEach((c) => a.coins.add(c));
      a.templates.push(template(t));
      byAuthor.set(t.author_id, a);
    }
    console.log(`  search ${q}: ${tweets.length} posts`);
  }

  const ranked = [...byAuthor.entries()]
    .map(([id, a]) => ({ id, ...a, user: users.get(id) }))
    .filter((a) => a.user && !known.has(a.user.username.toLowerCase()))
    .filter((a) => !RELAY.test(a.user!.username) && !RELAY.test(a.user!.name ?? ""))
    .filter((a) => a.coins.size >= MIN_COINS)
    // Auto-posters: most posts share one template once the coin is stripped out.
    .filter((a) => a.templates.length < 3 || new Set(a.templates).size / a.templates.length > 0.5)
    .sort((a, b) => b.coins.size - a.coins.size)
    .slice(0, MAX_PROFILES);

  // Follower counts + bio, one lookup each
  const candidates: Array<{ user: XUser; coins: number; sample: string }> = [];
  for (const a of ranked) {
    const p = x(["user", "get", a.user!.username])?.data as XUser | undefined;
    spent.profiles++;
    if (!p || (p.public_metrics?.followers_count ?? 0) < MIN_FOLLOWERS) continue;
    candidates.push({ user: p, coins: a.coins.size, sample: `https://x.com/${p.username}/status/${a.sample}` });
  }
  console.log(`  ${byAuthor.size} authors called coins · ${ranked.length} past the filters · ${candidates.length} with ${MIN_FOLLOWERS}+ followers`);

  // 2. Wallets
  const pumpX = new Map<string, Array<{ svm: string | null; username: string | null }>>();
  for (const a of loadJson<{ accounts: Array<{ x_username: string; svm: string | null; username: string | null }> }>("pump_x.json", { accounts: [] }).accounts) {
    const k = a.x_username.toLowerCase();
    pumpX.set(k, [...(pumpX.get(k) ?? []), a]);
  }
  const kollector = loadJson<{ accounts: Record<string, Array<{ address: string; platform: string }>> }>("kollector.json", { accounts: {} }).accounts;

  const callers: Caller[] = [];
  let walletSearches = 0;
  for (const c of candidates) {
    const h = c.user.username;
    const wallets: Proof[] = [];
    const add = (address: string, proof: Proof["proof"], source_url: string) => {
      if (!wallets.some((w) => w.address === address)) wallets.push({ address, proof, source_url });
    };
    if (walletSearches < MAX_WALLET_SEARCHES) {
      walletSearches++;
      const { tweets } = search(`from:${h} ("my wallet" OR "my main" OR "my public wallet" OR "my addy" OR "copy my" OR "wallet in bio" OR "copytrade me")`, 20);
      const own = new Map<string, string>();
      for (const t of tweets) for (const w of walletsIn(textOf(t), true)) if (!own.has(w)) own.set(w, t.id);
      // Someone who "owns" many wallets in their posts is reposting others; one or two is a person's main + side.
      if (own.size <= 2) for (const [w, id] of own) add(w, "tweet", `https://x.com/${h}/status/${id}`);
    }
    for (const w of walletsIn(c.user.description ?? "", false)) add(w, "bio", `https://x.com/${h}`);
    for (const p of pumpX.get(h.toLowerCase()) ?? []) if (p.svm) add(p.svm, "pump_profile", `https://pump.fun/profile/${p.username ?? p.svm}`);
    for (const k of kollector[h.toLowerCase()] ?? []) add(k.address, "kollector", `https://dethective.com/kollector/?q=${h}`);
    callers.push({
      handle: h,
      name: c.user.name ?? null,
      followers: c.user.public_metrics?.followers_count ?? 0,
      coins: c.coins,
      sample_url: c.sample,
      avatar_url: c.user.profile_image_url ?? null,
      wallets,
    });
  }

  return callers;
}

function finish(callers: Caller[], kols: Array<{ handle: string; wallet_address: string }>, known: Set<string>, knownWallets: Set<string>) {
  callers.sort((a, b) => b.wallets.length - a.wallets.length || b.followers - a.followers);
  const previous = loadJson<{ callers: Caller[] }>("x_callers.json", { callers: [] }).callers;
  const merged = new Map(previous.map((c) => [c.handle.toLowerCase(), c]));
  for (const c of callers) merged.set(c.handle.toLowerCase(), c); // this run's read wins
  const all = [...merged.values()];
  writeFileSync(OUT, JSON.stringify({ generated_at: new Date().toISOString(), callers: all }, null, 1) + "\n");

  const withWallet = callers.filter((c) => c.wallets.length);
  console.log(`\n  → seed/x_callers.json: ${callers.length} callers this run, ${withWallet.length} with a wallet (${all.length} kept in total)`);
  console.log(`    by proof: ${["tweet", "bio", "pump_profile", "kolscan", "cielo", "gmgn", "kollector"].map((p) => `${p} ${callers.filter((c) => c.wallets.some((w) => w.proof === p)).length}`).join(" · ")}`);
  console.log(`    X spent: ${spent.searches} searches, ${spent.posts} posts read, ${spent.profiles} profile lookups`);

  if (PROMOTE) {
    const today = new Date().toISOString().slice(0, 10);
    let added = 0;
    for (const c of all) {
      // Kollector alone isn't proof we can show; the other three are first-party.
      const w = c.wallets.find((p) => p.proof !== "kollector" && !knownWallets.has(p.address));
      if (!w || known.has(c.handle.toLowerCase())) continue;
      kols.push({
        handle: c.handle,
        display_name: c.name,
        wallet_address: w.address,
        chain: "solana",
        source_url: w.source_url,
        source_note:
          w.proof === "tweet" ? "First-party: posted this wallet himself on X."
          : w.proof === "bio" ? "First-party: wallet in his X bio."
          : w.proof === "pump_profile" ? "pump.fun profile linked to this X account (pump.fun X sign-in)."
          : `${w.proof} profile for this X account, confirmed by the account.`,
        verified: w.proof !== "pump_profile",
        added_at: today,
        followers: c.followers,
        avatar_url: c.avatar_url,
        x_username: c.handle,
      } as never);
      known.add(c.handle.toLowerCase());
      knownWallets.add(w.address);
      added++;
    }
    writeFileSync(KOLS, JSON.stringify(kols, null, 2));
    console.log(`    promoted ${added} into seed/kols.json → npm run score-callouts -- --new`);
  }
}

main();
