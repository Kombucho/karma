import { lookup } from "node:dns/promises";
import type { KV } from "../cache";
import { RateLimiter, fetchJson } from "../http";

/**
 * Project wallets: the addresses a project publishes for itself (treasury multisig, team, vesting, its own contracts),
 * so a documented treasury reads as the team's bag, not as a cabal. WTH (Robinhood, 18 Oct) read COORDINATED off one
 * "cluster": a purse that funded its Safe multisig (16.4%) and one wallet. Its docs list that Safe as the control
 * multisig, next to the hook, executor and fee claimer.
 *
 * The sources are the website links DexScreener carries for the coin and a few doc pages under them. That text is
 * untrusted and is never interpreted: only addresses and the label words around them are pulled out by pattern.
 * Fetches are https to public hostnames only, small, few and short, and the result is cached for hours.
 */

export type ProjectRole = "treasury" | "team" | "vesting" | "liquidity" | "protocol";

export interface ProjectAddress {
  address: string;
  role: ProjectRole;
  /** The label words the docs put beside it, trimmed ("CONTROL EXPLORER ↗ Safe multisig"). */
  label: string;
  /** The docs mention a lock, vesting or timelock beside this address. */
  lock_stated: boolean;
  url: string;
}

export interface ProjectDocs {
  site: string | null;
  pages: string[];
  addresses: ProjectAddress[];
  /** Whole-docs mentions, for the readout: what the docs say about value accrual and locks. */
  mentions: { buyback: boolean; burn: boolean; lock: boolean; vesting: boolean };
}

const dexLimiter = new RateLimiter(250);
const CACHE_TTL = 6 * 3600;
const PAGE_TIMEOUT_MS = 6000;
const PAGE_MAX_BYTES = 1_500_000;
const MAX_PAGES = 5;
const MAX_REDIRECTS = 3;
/** Doc paths tried under the site, then same-site links whose path or text names one of these. */
const DOC_PATHS = ["/docs", "/tokenomics", "/whitepaper"];
const DOC_WORDS = /docs|documentation|tokenomics|whitepaper|litepaper|gitbook/i;
/** Label words beside an address, in priority order. */
const ROLE_WORDS: Array<[ProjectRole, RegExp]> = [
  ["vesting", /\b(vesting|vested|locker|timelock|time-lock|unlock)\b/i],
  ["treasury", /\b(treasury|multisig|multi-sig|safe|control|admin|dao)\b/i],
  ["team", /\b(team|founder|dev wallet|developer|marketing|operations|ops wallet|reserve)\b/i],
  ["liquidity", /\b(liquidity|lp|pool|pair)\b/i],
  ["protocol", /\b(hook|executor|router|staking|rewards?|vault|fee|claimer|contract|distributor)\b/i],
];
const LOCK_WORDS = /\b(locked|lock|vesting|vested|timelock|unlock|cliff)\b/i;
const CONTEXT_CHARS = 120;
const EVM_ADDR = /0x[0-9a-fA-F]{40}/g;
const SOL_ADDR = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;

/** Only https, only public DNS names (no IP literals, no localhost or internal names). */
function safeUrl(raw: string, base?: string): URL | null {
  try {
    const u = new URL(raw, base);
    if (u.protocol !== "https:") return null;
    const h = u.hostname.toLowerCase();
    if (!h.includes(".") || h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return null;
    if (/^[\d.]+$/.test(h) || h.includes(":") || h.startsWith("[")) return null;
    return u;
  } catch {
    return null;
  }
}

/** Loopback, private, link-local, carrier-grade NAT, multicast and reserved ranges, IPv4 and IPv6. */
function privateIp(ip: string): boolean {
  const a = ip.toLowerCase();
  const v4 = a.startsWith("::ffff:") ? a.slice(7) : a;
  if (v4.includes(".")) {
    const [x, y] = v4.split(".").map(Number);
    return x === 0 || x === 10 || x === 127 || x >= 224 || (x === 100 && y >= 64 && y <= 127) || (x === 169 && y === 254) || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168) || (x === 192 && y === 0) || (x === 198 && (y === 18 || y === 19));
  }
  return a === "::" || a === "::1" || /^f[cd]/.test(a) || /^fe[89ab]/.test(a) || a.startsWith("ff");
}

const publicHost = async (host: string) => {
  const found = await lookup(host, { all: true });
  return found.length > 0 && found.every((x) => !privateIp(x.address));
};

/** The body up to PAGE_MAX_BYTES: stops reading there, so a huge or compressed-bomb page never lands in memory. */
async function readCapped(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < PAGE_MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  await reader.cancel().catch(() => undefined);
  return Buffer.concat(chunks).subarray(0, PAGE_MAX_BYTES).toString("utf8");
}

async function fetchPage(start: URL): Promise<string | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PAGE_TIMEOUT_MS);
  try {
    let url: URL | null = start;
    for (let hop = 0; hop <= MAX_REDIRECTS && url; hop++) {
      if (!(await publicHost(url.hostname))) return null;
      const res: Response = await fetch(url, { signal: ctrl.signal, redirect: "manual", headers: { "user-agent": "Mozilla/5.0 (karmawtf.app project reader)", accept: "text/html" } });
      if (res.status >= 300 && res.status < 400) {
        await res.body?.cancel().catch(() => undefined);
        const to = res.headers.get("location");
        url = to ? safeUrl(to, url.href) : null;
        continue;
      }
      if (!res.ok || !(res.headers.get("content-type") ?? "").includes("html")) return null;
      return await readCapped(res);
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Removes script, style and noscript blocks in one pass. These pages are attacker-written: no backtracking regexes. */
function dropBlocks(html: string): string {
  const open = /<(script|style|noscript)\b/gi;
  let out = "", at = 0;
  for (let m = open.exec(html); m; m = open.exec(html)) {
    out += html.slice(at, m.index) + " ";
    const close = new RegExp(`</${m[1]}>`, "gi");
    close.lastIndex = m.index;
    if (!close.exec(html)) return out;
    at = open.lastIndex = close.lastIndex;
  }
  return out + html.slice(at);
}

function textOf(html: string): string {
  return dropBlocks(html)
    .replace(/<[^<>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&#x2197;|&#8599;/g, "↗")
    .replace(/\s+/g, " ");
}

function docLinks(html: string, site: URL): URL[] {
  const out: URL[] = [];
  const open = /<a\b[^<>]*>/gi, close = /<\/a>/gi;
  for (let m = open.exec(html); m; m = open.exec(html)) {
    close.lastIndex = open.lastIndex;
    if (!close.exec(html)) break;
    const inner = html.slice(open.lastIndex, close.lastIndex - 4);
    open.lastIndex = close.lastIndex;
    const href = m[0].match(/href="([^"]+)"/i)?.[1];
    const u = href ? safeUrl(href, site.href) : null;
    if (!u) continue;
    const sameSite = u.hostname.replace(/^www\./, "") === site.hostname.replace(/^www\./, "");
    const gitbook = u.hostname.endsWith(".gitbook.io");
    if ((sameSite || gitbook) && (DOC_WORDS.test(u.pathname) || DOC_WORDS.test(u.hostname) || DOC_WORDS.test(textOf(inner)))) out.push(u);
  }
  return out;
}

/** Addresses in one page's text, each with the label words before it (bounded by the previous address) and after. */
function addressesIn(text: string, url: string, self: string): ProjectAddress[] {
  const re = self.startsWith("0x") ? EVM_ADDR : SOL_ADDR;
  const hits = [...text.matchAll(re)];
  const out: ProjectAddress[] = [];
  hits.forEach((m, i) => {
    const address = m[0];
    if (address.toLowerCase() === self.toLowerCase()) return;
    const prevEnd = i > 0 ? hits[i - 1].index! + hits[i - 1][0].length : 0;
    const before = text.slice(Math.max(prevEnd, m.index! - CONTEXT_CHARS), m.index!);
    const after = text.slice(m.index! + address.length, m.index! + address.length + 40).split(/0x[0-9a-fA-F]{6}|[1-9A-HJ-NP-Za-km-z]{32}/)[0];
    // The label word closest before the address wins ("…its own pool in. EXECUTOR ↗ ArbExecutor 0x…" is the
    // executor, not a pool), then the first one after it.
    const near = before.slice(-60);
    const lastAt = (w: RegExp) => Math.max(-1, ...[...before.matchAll(new RegExp(w.source, "gi"))].map((x) => x.index!));
    const firstAfter = (w: RegExp) => after.search(w);
    const scored = ROLE_WORDS.map(([r, w]) => ({ r, at: lastAt(w), next: firstAfter(w) }));
    const best = scored.filter((x) => x.at >= 0).sort((x, y) => y.at - x.at)[0] ?? scored.filter((x) => x.next >= 0).sort((x, y) => x.next - y.next)[0];
    const role = best?.r;
    if (!role) return;
    out.push({ address, role, label: near.trim().slice(-48), lock_stated: LOCK_WORDS.test(before + after), url });
  });
  return out;
}

/** The project's published addresses, from the sites DexScreener links for the coin. Cached; never throws. */
export async function readProjectDocs(dexChain: string, token: string, cache: KV): Promise<ProjectDocs | null> {
  const key = `projdocs1:${dexChain}:${token.toLowerCase()}`;
  const hit = await cache.get<{ v: ProjectDocs | null }>(key);
  if (hit) return hit.v;
  try {
    const pairs = await fetchJson<Array<{ info?: { websites?: Array<{ url: string; label?: string }> } }>>(`https://api.dexscreener.com/token-pairs/v1/${dexChain}/${token}`, {}, { limiter: dexLimiter });
    const raw = pairs?.flatMap((p) => p.info?.websites ?? []).map((w) => w.url)[0] ?? null;
    const site = raw ? safeUrl(raw) : null;
    if (!site) {
      await cache.set(key, { v: null }, CACHE_TTL);
      return null;
    }
    const home = await fetchPage(site);
    const queue = new Map<string, URL>();
    for (const p of DOC_PATHS) queue.set(new URL(p, site).href, new URL(p, site));
    if (home) for (const u of docLinks(home, site)) queue.set(u.href.split("#")[0], u);
    queue.delete(site.href);
    const extra = [...queue.values()].slice(0, MAX_PAGES - 1);
    const pages = [{ url: site, html: home }, ...(await Promise.all(extra.map(async (u) => ({ url: u, html: await fetchPage(u) }))))].filter(
      (p): p is { url: URL; html: string } => !!p.html,
    );
    const byAddr = new Map<string, ProjectAddress>();
    let all = "";
    for (const p of pages) {
      const text = textOf(p.html);
      all += " " + text;
      for (const a of addressesIn(text, p.url.href, token)) {
        const k = a.address.toLowerCase();
        const prev = byAddr.get(k);
        // Keep the strongest reading across pages: a treasury/team/vesting label beats a generic contract one.
        if (!prev || ROLE_WORDS.findIndex(([r]) => r === a.role) < ROLE_WORDS.findIndex(([r]) => r === prev.role)) byAddr.set(k, { ...a, lock_stated: a.lock_stated || !!prev?.lock_stated });
      }
    }
    const v: ProjectDocs = {
      site: site.href,
      pages: pages.map((p) => p.url.href),
      addresses: [...byAddr.values()],
      mentions: {
        buyback: /\bbuy[- ]?backs?\b/i.test(all),
        burn: /\b(burn|burned|burnt|burning)\b/i.test(all),
        lock: /\b(locked|liquidity lock|team lock)\b/i.test(all),
        vesting: /\b(vesting|vested|cliff)\b/i.test(all),
      },
    };
    await cache.set(key, { v }, CACHE_TTL);
    return v;
  } catch {
    return null;
  }
}

/**
 * Gnosis Safe proxies among `codes` (address → runtime bytecode): the 171-byte proxy that answers masterCopy()
 * (selector a619486e) and delegates everything else. A Safe is a multisig, a team's or a DAO's, never a buyer.
 */
export function isSafeProxy(code: string | null | undefined): boolean {
  return !!code && code.length < 600 && code.toLowerCase().includes("a619486e");
}

/** A top holder that is the project's own: published in its docs, or a Safe multisig by its code. */
export interface ProjectWallet {
  wallet: string;
  pct_supply: number;
  role: ProjectRole;
  source: "docs" | "code" | "both";
  label: string | null;
  lock_stated: boolean;
  url: string | null;
}

/** Roles that are a bag over the market (the team can sell it), unlike the protocol's own contracts or its pools. */
export const OVERHANG_ROLES = new Set<ProjectRole>(["treasury", "team", "vesting"]);

export function matchProjectWallets(holders: Array<{ wallet: string; pct_supply: number }>, docs: ProjectDocs | null, safes: Set<string>): ProjectWallet[] {
  const byAddr = new Map((docs?.addresses ?? []).map((a) => [a.address.toLowerCase(), a]));
  const out: ProjectWallet[] = [];
  for (const h of holders) {
    const k = h.wallet.toLowerCase();
    const d = byAddr.get(k);
    const safe = safes.has(k);
    if (!d && !safe) continue;
    out.push({
      wallet: h.wallet,
      pct_supply: h.pct_supply,
      role: d?.role ?? "treasury",
      source: d && safe ? "both" : d ? "docs" : "code",
      label: d?.label ?? (safe ? "Safe multisig" : null),
      lock_stated: !!d?.lock_stated,
      url: d?.url ?? null,
    });
  }
  return out;
}

/** Clusters without the project's own wallets: a purse that funded the team's Safe is the team, not a cabal. */
export function withoutProjectWallets<C extends { members: string[]; member_count: number; pct_total: number }>(clusters: C[], pw: ProjectWallet[], pctOf: (w: string) => number): C[] {
  if (!pw.length) return clusters;
  const own = new Set(pw.map((p) => p.wallet.toLowerCase()));
  return clusters
    .map((c) => {
      const members = c.members.filter((m) => !own.has(m.toLowerCase()));
      return { ...c, members, member_count: members.length, pct_total: members.reduce((a, m) => a + pctOf(m), 0) };
    })
    .filter((c) => c.member_count >= 2);
}

/**
 * The team's bag: documented treasury/team/vesting wallets, and an undocumented Safe only when it holds real size
 * (anyone can own a Safe; WTH's second one held 0.7%). Every Safe still stays out of the clusters.
 */
const CODE_SAFE_MIN_PCT = 3;
export function teamBag(pw: ProjectWallet[]): ProjectWallet[] {
  return pw.filter((p) => OVERHANG_ROLES.has(p.role) && (p.source !== "code" || p.pct_supply >= CODE_SAFE_MIN_PCT));
}

/** "16.4% in the team's Safe multisig (documented, no lock stated)" */
export function projectBagText(pw: ProjectWallet[]): string | null {
  const bag = teamBag(pw);
  if (!bag.length) return null;
  const pct = bag.reduce((a, p) => a + p.pct_supply, 0);
  const safe = bag.some((p) => p.source !== "docs" && p.label === "Safe multisig") || bag.some((p) => /safe|multisig/i.test(p.label ?? ""));
  const what = bag.every((p) => p.role === "vesting") ? "vesting" : safe ? "the team's Safe multisig" : bag.some((p) => p.role === "treasury") ? "the project treasury" : "team wallets";
  const how = bag.some((p) => p.source !== "code") ? "documented" : "by its code, not documented";
  const lock = bag.some((p) => p.lock_stated) ? "a lock or vesting stated" : "no lock stated";
  return `${pct.toFixed(1)}% in ${what} (${how}, ${lock})`;
}
