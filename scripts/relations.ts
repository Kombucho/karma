/**
 * Rebuild the relationship records (src/lib/karma/relations.ts) from what Karma already knows:
 *
 *   lead-up rounds (data/lead-up.json)  precedes / follows a caller (pattern), peer groups (pattern)
 *   deep funder reads                   funded (proven), only past the exchange/service gate
 *   wallet memory                       side wallets of callers, purses that seeded bundle wallets (proven)
 *   /proof crews (seed/proof.json)      crew mates: two wallets in the same creation blocks 2+ times (pattern)
 *
 * A pattern edge turns proven when the chain shows the tie: a peer pair with one (non-service) funder, a
 * precedes/follows edge where one side funded the other.
 *
 *   npx tsx scripts/relations.ts            # build and write
 *   npx tsx scripts/relations.ts --dry      # build and print, write nothing
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { FileCache } from "../src/lib/karma/cache";
import { walletFunderDeep } from "../src/lib/karma/engine/coin";
import { edge, listRelations, writeRelations, type Relation } from "../src/lib/karma/relations";
import { excludedFunders } from "../src/lib/karma/registry";
import { SCORING } from "../src/lib/karma/scoring.config";
import { SolanaRpc } from "../src/lib/karma/sources/solana";
import { funderGate } from "../src/lib/karma/sources/wallet-history";
import { listSightings } from "../src/lib/karma/wallet-memory";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

/** Funder walk for wallets the deep read hasn't seen yet: 5k signatures, enough for anything but a busy trader. */
const NEW_FUNDER_PAGES = 5;
/** Crew mates share at least this many creation blocks. A /proof crew is 3+ launches; a pair inside it, 2+. */
const CREW_PAIR_MIN = 2;

interface Conclusion { id: string; kind: string; stats: Record<string, unknown>; premises: string[] }
interface Crew { wallets: string[]; launches: Array<{ mint: string; wallets: Array<{ wallet: string; sig?: string | null }> }> }

const cache = new FileCache();
const rpc = SolanaRpc.fromEnv(cache);
type Half = { wallet: string; r: Relation };

function leadUp(): { halves: Half[]; groups: string[][]; callerOf: Map<string, string> } {
  const d = JSON.parse(readFileSync(path.join(process.cwd(), "data", "lead-up.json"), "utf8")) as { conclusions: Conclusion[] };
  const halves: Half[] = [];
  const groups: string[][] = [];
  const callerOf = new Map<string, string>();
  for (const c of d.conclusions) {
    const s = c.stats;
    if (c.kind === "precedes" || c.kind === "follows") {
      halves.push(...edge(String(s.wallet), String(s.caller), {
        kind: c.kind,
        tier: "pattern",
        premises: [c.id, ...c.premises],
        role: (s.role as string) ?? null,
        stats: { k: s.k as number, n: s.n as number, elsewhere: s.elsewhere as number, p: s.p as number, sol: (s.sol as number) ?? null, wins: s.wins as number, bad: s.bad as number },
        source: "lead-up",
      }));
    } else if (c.kind === "peer_group") {
      const ws = String(s.wallets).split(",");
      groups.push(ws);
      for (const w of ws) callerOf.set(w, String(s.caller));
      for (let i = 0; i < ws.length; i++)
        for (let j = i + 1; j < ws.length; j++)
          halves.push(...edge(ws[i], ws[j], { kind: "peer", tier: "pattern", premises: [c.id], role: (s.role as string) ?? null, stats: { caller: String(s.caller), together: s.together as number }, source: "lead-up" }, true));
    }
  }
  return { halves, groups, callerOf };
}

/** First funder of each wallet, kept only when the funder is a person: not on the exchange list, not a service. */
async function funders(wallets: string[]): Promise<{ halves: Half[]; funderOf: Map<string, { funder: string; sig: string | null }>; services: Set<string> }> {
  const excluded = excludedFunders();
  const c = SCORING.coin;
  const gateCfg = { farmRecipients: c.farmRecipients, exchangeBalanceSol: c.exchangeBalanceSol, fanoutSampleTx: c.fanoutSampleTx, serviceSpanHours: c.serviceSpanHours };
  const halves: Half[] = [];
  const funderOf = new Map<string, { funder: string; sig: string | null }>();
  const services = new Set<string>();
  const verdict = new Map<string, boolean>();
  let read = 0, deep = 0, gated = 0;
  for (const w of wallets) {
    const cached = await cache.get<{ funder: string | null; first_sig: string | null }>(`funder_deep:${w}`);
    const f = cached ?? (await walletFunderDeep(rpc, w, cache, NEW_FUNDER_PAGES).catch(() => null));
    read++;
    if (!f?.funder) { deep++; continue; }
    if (!verdict.has(f.funder)) {
      const service = excluded.has(f.funder) || (await funderGate(rpc, f.funder, cache, gateCfg).catch(() => null))?.exchange === true;
      verdict.set(f.funder, service);
    }
    if (verdict.get(f.funder)) { services.add(f.funder); gated++; continue; }
    funderOf.set(w, { funder: f.funder, sig: f.first_sig });
    halves.push(...edge(f.funder, w, { kind: "funded", tier: "proven", premises: f.first_sig ? [f.first_sig] : [], source: "funder" }));
    if (read % 20 === 0) process.stdout.write(`\r  funders: ${read}/${wallets.length}`);
  }
  console.log(`\r  funders: ${wallets.length} wallets, ${funderOf.size} with a personal funder, ${deep} too deep or unread, ${gated} funded by ${services.size} exchanges/services (dropped)`);
  return { halves, funderOf, services };
}

async function memory(): Promise<Half[]> {
  const halves: Half[] = [];
  for (const [wallet, list] of await listSightings()) {
    for (const s of list) {
      if (!s.with) continue;
      if (s.kind === "side_wallet")
        halves.push(...edge(wallet, s.with, { kind: "side_wallet", tier: "proven", premises: s.sig ? [s.sig] : [s.mint], source: "memory" }));
      else if (s.kind === "seeded")
        halves.push(...edge(wallet, s.with, { kind: "funded", tier: "proven", premises: s.sig ? [s.sig] : [], stats: { bundled: s.mint }, source: "memory" }));
    }
  }
  return halves;
}

function crews(): Half[] {
  const { crews } = JSON.parse(readFileSync(path.join(process.cwd(), "seed", "proof.json"), "utf8")) as { crews: Crew[] };
  const halves: Half[] = [];
  for (const crew of crews) {
    const shared = new Map<string, string[]>();
    for (const l of crew.launches) {
      const ws = [...new Set(l.wallets.map((x) => x.wallet))].sort();
      for (let i = 0; i < ws.length; i++)
        for (let j = i + 1; j < ws.length; j++) {
          const k = `${ws[i]}|${ws[j]}`;
          shared.set(k, [...(shared.get(k) ?? []), l.mint]);
        }
    }
    for (const [k, mints] of shared) {
      if (mints.length < CREW_PAIR_MIN) continue;
      const [a, b] = k.split("|");
      halves.push(...edge(a, b, { kind: "crew", tier: "pattern", premises: mints, stats: { launches: mints.length, crew_size: crew.wallets.length }, source: "proof" }, true));
    }
  }
  return halves;
}

/** Pattern → proven where the chain shows the tie. */
function promote(halves: Half[], funderOf: Map<string, { funder: string; sig: string | null }>): number {
  let n = 0;
  for (const h of halves) {
    if (h.r.tier === "proven") continue;
    const a = funderOf.get(h.wallet), b = funderOf.get(h.r.other);
    const proof =
      h.r.kind === "peer" && a && b && a.funder === b.funder ? [a.sig, b.sig]
      : (h.r.kind === "precedes" || h.r.kind === "follows") && (a?.funder === h.r.other || b?.funder === h.wallet) ? [a?.funder === h.r.other ? a.sig : b?.sig]
      : null;
    if (!proof) continue;
    h.r = { ...h.r, tier: "proven", premises: [...proof.filter((x): x is string => !!x), ...h.r.premises], stats: { ...h.r.stats, funder: (a ?? b)!.funder } };
    n++;
  }
  return n;
}

async function main() {
  const dry = process.argv.includes("--dry");
  const before = await listRelations();
  const lu = leadUp();
  const leadWallets = [...new Set(lu.halves.filter((h) => h.r.kind !== "peer" && h.r.dir === "out").map((h) => h.wallet))];
  const fu = await funders(leadWallets);
  const mem = await memory();
  const cr = crews();
  const halves = [...lu.halves, ...fu.halves, ...mem, ...cr];
  const promoted = promote(halves, fu.funderOf);

  // One count per edge: directed edges by their out half, symmetric ones by the half whose wallet sorts first.
  const count = (pred: (h: Half) => boolean) => halves.filter((h) => (h.r.dir === "out" || (h.r.dir === null && h.wallet < h.r.other)) && pred(h)).length;
  for (const k of ["precedes", "follows", "peer", "funded", "side_wallet", "crew"])
    console.log(`  ${k.padEnd(12)} ${String(count((h) => h.r.kind === k)).padStart(5)} edges, ${count((h) => h.r.kind === k && h.r.tier === "proven")} proven`);
  console.log(`  ${promoted / 2} pattern edges proven by a shared or direct funder; ${new Set(halves.map((h) => h.wallet)).size} wallets`);
  for (const h of halves.filter((x) => (x.r.dir === "out" || (x.r.dir === null && x.wallet < x.r.other)) && x.r.tier === "proven" && x.r.source === "lead-up"))
    console.log(`    ${h.r.kind.padEnd(9)} ${h.wallet.slice(0, 6)} ↔ ${h.r.other.slice(0, 6)}  funder ${String(h.r.stats?.funder).slice(0, 6)}  (${h.r.premises[0]?.slice(0, 12)}…)`);

  const wallets = new Set(halves.map((h) => h.wallet));
  if (before.size >= 50 && wallets.size < before.size / 2 && process.env.RELATIONS_FORCE !== "1")
    throw new Error(`relations: wallets fell ${before.size} → ${wallets.size}; not overwriting (RELATIONS_FORCE=1 if that's real)`);
  if (dry) return;
  const rows = await writeRelations(halves, before);
  console.log(`  → ${rows} rel: rows written (${before.size} before)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
