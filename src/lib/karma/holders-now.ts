import { db } from "./db";
import { INFRA_OWNERS } from "./constants";
import type { SolanaRpc } from "./sources/solana";
import { sybilFor, tradesOnFomo } from "./data";
import type { CoinHolder } from "./engine/coin";
import { xFromBio } from "./sources/pump-profile";
import type { Sighting } from "./wallet-memory";
import { dominantPlatform, platformLabel, type PlatformTally } from "./platform-memory";

/**
 * Who holds it now, and what's their record. The launch lenses describe minute one; by day two the risk is the
 * wallets sitting on supply today. Every top holder is looked up against everything Karma remembers (caller
 * grade, dev grade, wallet memory, Sybil farms, Fomo) in one query, and the book is summed into a share of supply
 * held by wallets with a bad record, a clean one, or none.
 *
 * Snapshots: each fresh scan keeps the top holders under `snap:<mint>` (newest first, capped), so the next look
 * can say who arrived, who left, who's adding and who's selling.
 */

export type HolderVerdict = "bad" | "good" | "unknown";
export interface HolderRecord {
  wallet: string;
  pct: number;
  verdict: HolderVerdict;
  /** Short, worst first: "caller F", "dev D", "bundled 7 launches", "side wallet of 9z33…". */
  tags: string[];
  handle: string | null;
  /** Karma has never graded this wallet (no caller/trader report, no dev check): worth a look. */
  unchecked: boolean;
}
export interface HoldersNow {
  rows: HolderRecord[];
  bad_pct: number;
  good_pct: number;
  unknown_pct: number;
  /** Change since the previous snapshot, when there is one. */
  since: { at: number; entered: Array<{ wallet: string; pct: number }>; left: Array<{ wallet: string; was: number }>; up: Array<{ wallet: string; from: number; to: number }>; down: Array<{ wallet: string; from: number; to: number }> } | null;
}

const SKIP_KINDS = new Set(["lp_or_infra", "bonding_curve"]);
const short = (w: string) => `${w.slice(0, 4)}…${w.slice(-4)}`;
const BAD = new Set(["D", "F"]);
const GOOD = new Set(["S", "A", "B"]);

/** A wallet's trading style (engine/fingerprint.ts), kept under `style:<wallet>` for the holder panel. */
export interface StyleFact { klass: string; verdict: string; one_shot_share: number | null; checked_at: number }

export async function rememberStyle(read: { wallet: string; klass: string; verdict: string; one_shot_share: number | null; checked_at: number }): Promise<void> {
  const c = db();
  if (!c || read.klass === "no-data") return;
  const v: StyleFact = { klass: read.klass, verdict: read.verdict, one_shot_share: read.one_shot_share, checked_at: read.checked_at };
  await c.from("wallet_facts").upsert({ key: `style:${read.wallet}`, v, exp: null, updated_at: new Date().toISOString() }, { onConflict: "key" });
}

const STYLE_TAG: Record<string, { tag: string; bad: boolean }> = {
  dumper: { tag: "dumps whole bag at once", bad: true },
  sniper: { tag: "sniper", bad: true },
  "bot/scalper": { tag: "scalper", bad: false },
  "paper-hands": { tag: "paper hands", bad: false },
  "bag-whale": { tag: "diamond hands", bad: false },
  "patient-trader": { tag: "position trader", bad: false },
  mixed: { tag: "mixed trader", bad: false },
};

interface Facts {
  callrep?: { kind?: string; trust?: { grade?: string } | null; handle?: string | null; identity?: { x_username?: string | null; x_in_bio?: string | null; bio?: string | null; username?: string | null } | null };
  devrep?: { is_dev?: boolean | null; dumps?: number; launches?: number; trust?: { grade?: string } | null };
  seen?: { sightings?: Sighting[] };
  style?: StyleFact;
  plat?: PlatformTally;
}

async function factsFor(wallets: string[]): Promise<Map<string, Facts>> {
  const out = new Map<string, Facts>();
  const c = db();
  if (!c || !wallets.length) return out;
  const keys = wallets.flatMap((w) => [`callrep:${w}`, `devrep:${w}`, `seen:${w}`, `style:${w}`, `plat:${w}`]);
  try {
    for (let i = 0; i < keys.length; i += 150) {
      const { data } = await c.from("wallet_facts").select("key, v").in("key", keys.slice(i, i + 150));
      for (const r of data ?? []) {
        const [kind, wallet] = String(r.key).split(":");
        const f = out.get(wallet) ?? {};
        (f as Record<string, unknown>)[kind] = r.v;
        out.set(wallet, f);
      }
    }
  } catch {}
  return out;
}

function judge(h: CoinHolder, f: Facts | undefined): HolderRecord {
  const bad: string[] = [];
  const good: string[] = [];
  const neutral: string[] = []; // a C: on record, neither cleared nor flagged
  const sort = (grade: string, tag: string) => (BAD.has(grade) ? bad : GOOD.has(grade) ? good : neutral).push(tag);
  const callerGrade = f?.callrep?.trust?.grade ?? h.grade ?? null;
  if (callerGrade) sort(callerGrade, `${f?.callrep?.kind === "apes" ? "trader" : "caller"} ${callerGrade}`);
  const devGrade = f?.devrep?.is_dev ? f.devrep.trust?.grade ?? null : null;
  if (devGrade) sort(devGrade, `dev ${devGrade}`);
  const s = f?.seen?.sightings ?? [];
  const launches = new Set(s.filter((x) => x.kind === "bundle" || x.kind === "fast_exit").map((x) => x.mint));
  const fast = s.filter((x) => x.kind === "fast_exit").length;
  if (launches.size >= 2 && fast) bad.push(`bundled ${launches.size} launches`);
  const fronts = s.filter((x) => x.kind === "front_run");
  if (fronts.length >= 3) bad.push(`front-ran ${fronts.length} calls`);
  const side = s.find((x) => x.kind === "side_wallet");
  if (side?.with) bad.push(`side wallet of ${short(side.with)}`);
  if (s.some((x) => x.kind === "seeded")) bad.push("funds bundle wallets");
  // Trading style: a dumper or a sniper is a bad record; the rest describe how they trade.
  const st = f?.style ? STYLE_TAG[f.style.klass] : undefined;
  if (st) (st.bad ? bad : neutral).push(st.tag);
  const sybil = sybilFor(h.wallet);
  if (sybil) bad.push(`sybil ${sybil.role}`);
  const tags = [...bad, ...neutral, ...good];
  const plat = dominantPlatform(f?.plat);
  if (plat && plat.id !== "fomo") tags.push(`trades via ${platformLabel(plat.id, plat.name)}`);
  if (tradesOnFomo(h.wallet) || plat?.id === "fomo") tags.push("on Fomo");
  return {
    wallet: h.wallet,
    pct: h.pct_supply,
    verdict: bad.length ? "bad" : good.length ? "good" : "unknown",
    tags,
    handle: f?.callrep?.identity?.x_username ?? f?.callrep?.identity?.x_in_bio ?? xFromBio(f?.callrep?.identity?.bio) ?? f?.callrep?.handle ?? h.handle ?? f?.callrep?.identity?.username ?? null,
    unchecked: !f?.callrep || !f?.devrep || !f?.style,
  };
}

type Snap = { t: number; h: Array<[string, number]> };
const SNAP_KEY = (mint: string) => `snap:${mint}`;
const SNAP_EVERY_S = 3600;
const SNAP_KEEP = 48;

async function snapshots(mint: string): Promise<Snap[]> {
  const c = db();
  if (!c) return [];
  const { data } = await c.from("wallet_facts").select("v").eq("key", SNAP_KEY(mint)).maybeSingle();
  return ((data?.v as { snaps?: Snap[] } | undefined)?.snaps ?? []).sort((a, b) => b.t - a.t);
}

/** The one write path for snapshots: hourly gate, newest first, SNAP_KEEP kept. "skipped" = a snapshot under an hour old exists. */
async function writeSnapshot(mint: string, h: Array<[string, number]>, at: number): Promise<"written" | "skipped" | "no_db"> {
  const c = db();
  if (!c) return "no_db";
  const snaps = await snapshots(mint).catch(() => []);
  if (snaps[0] && at - snaps[0].t < SNAP_EVERY_S) return "skipped";
  const v = { mint, snaps: [{ t: at, h }, ...snaps].slice(0, SNAP_KEEP) };
  const { error } = await c.from("wallet_facts").upsert({ key: SNAP_KEY(mint), v, exp: null, updated_at: new Date().toISOString() }, { onConflict: "key" });
  if (error) throw new Error(`snapshot write failed: ${error.message}`);
  return "written";
}

/** Keep this scan's top holders as a dated snapshot (at most one an hour, newest SNAP_KEEP kept). */
export async function recordSnapshot(mint: string, holders: CoinHolder[], at: number): Promise<void> {
  const h = holders.filter((x) => !SKIP_KINDS.has(x.kind)).slice(0, 30).map((x) => [x.wallet, Math.round(x.pct_supply * 100) / 100] as [string, number]);
  await writeSnapshot(mint, h, at).catch(() => {});
}

const SYSTEM_PROGRAM = "11111111111111111111111111111111";

/**
 * Light snapshot for the scheduled snapshotter: no full scan, four RPC calls. Top 20 token accounts and the
 * supply, then each account's owner, then each owner's program. Infra is dropped the way the full scan drops it
 * (INFRA_OWNERS, any owner that isn't a plain System-Program wallet) plus any single owner on half the supply
 * (a curve or vault). Writes through the same storage as recordSnapshot; the computed pairs come back either way.
 */
export async function snapshotTopHolders(
  rpc: SolanaRpc,
  mint: string,
  at: number,
): Promise<{ status: "written" | "skipped" | "no_db" | "empty"; pairs: Array<[string, number]>; rpc_calls: number }> {
  type Largest = { value: Array<{ address: string; amount: string }> };
  type Supply = { value: { amount: string } };
  type Parsed = { value: Array<{ data?: { parsed?: { info?: { owner?: string } } } } | null> };
  type Owners = { value: Array<{ owner: string } | null> };
  const [largest, supply] = await Promise.all([
    rpc.call<Largest>("getTokenLargestAccounts", [mint, { commitment: "confirmed" }]),
    rpc.call<Supply>("getTokenSupply", [mint, { commitment: "confirmed" }]),
  ]);
  let rpcCalls = 2;
  const supplyRaw = BigInt(supply.value.amount || "0");
  const accounts = largest.value.filter((a) => BigInt(a.amount || "0") > 0n);
  if (!accounts.length || supplyRaw <= 0n) return { status: "empty", pairs: [], rpc_calls: rpcCalls };

  const parsed = await rpc.call<Parsed>("getMultipleAccounts", [accounts.map((a) => a.address), { encoding: "jsonParsed" }]);
  rpcCalls++;
  const byOwner = new Map<string, bigint>();
  accounts.forEach((a, i) => {
    const owner = parsed.value[i]?.data?.parsed?.info?.owner;
    if (owner) byOwner.set(owner, (byOwner.get(owner) ?? 0n) + BigInt(a.amount));
  });

  const owners = [...byOwner.keys()];
  const programs = new Map<string, string>();
  if (owners.length) {
    const infos = await rpc.call<Owners>("getMultipleAccounts", [owners, { encoding: "base64", dataSlice: { offset: 0, length: 0 } }]);
    rpcCalls++;
    infos.value.forEach((info, j) => programs.set(owners[j], info?.owner ?? SYSTEM_PROGRAM));
  }

  const pct = (amt: bigint) => Number((amt * 1_000_000n) / supplyRaw) / 10_000;
  const pairs = owners
    .filter((o) => !INFRA_OWNERS.has(o) && programs.get(o) === SYSTEM_PROGRAM && byOwner.get(o)! * 2n < supplyRaw)
    .map((o) => [o, Math.round(pct(byOwner.get(o)!) * 100) / 100] as [string, number])
    .sort((a, b) => b[1] - a[1]);
  // Nothing but infra (or an unreadable book): an empty snapshot would read as "everyone left", so don't write one.
  if (!pairs.length) return { status: "empty", pairs, rpc_calls: rpcCalls };
  const status = await writeSnapshot(mint, pairs, at);
  return { status, pairs, rpc_calls: rpcCalls };
}

function diff(prev: Snap, now: Array<[string, number]>): NonNullable<HoldersNow["since"]> {
  const before = new Map(prev.h);
  const after = new Map(now);
  const MOVE = 0.5; // percentage points of supply
  return {
    at: prev.t,
    entered: now.filter(([w, p]) => !before.has(w) && p >= 1).map(([wallet, pct]) => ({ wallet, pct })),
    left: prev.h.filter(([w, p]) => !after.has(w) && p >= 1).map(([wallet, was]) => ({ wallet, was })),
    up: now.filter(([w, p]) => before.has(w) && p - before.get(w)! >= MOVE).map(([wallet, to]) => ({ wallet, from: before.get(wallet)!, to })),
    down: now.filter(([w, p]) => before.has(w) && before.get(w)! - p >= MOVE).map(([wallet, to]) => ({ wallet, from: before.get(wallet)!, to })),
  };
}

export async function holdersNow(mint: string, holders: CoinHolder[], scannedAt: number): Promise<HoldersNow> {
  const top = holders.filter((h) => !SKIP_KINDS.has(h.kind)).slice(0, 20);
  const facts = await factsFor(top.map((h) => h.wallet));
  const rows = top.map((h) => judge(h, facts.get(h.wallet)));
  const sum = (v: HolderVerdict) => rows.filter((r) => r.verdict === v).reduce((a, r) => a + r.pct, 0);
  // The previous snapshot older than this scan (the one this scan wrote, if any, is skipped).
  const prev = (await snapshots(mint).catch(() => [])).find((s) => s.t < scannedAt - 60);
  const now = top.map((h) => [h.wallet, Math.round(h.pct_supply * 100) / 100] as [string, number]);
  return { rows, bad_pct: sum("bad"), good_pct: sum("good"), unknown_pct: sum("unknown"), since: prev ? diff(prev, now) : null };
}
