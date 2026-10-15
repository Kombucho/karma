/**
 * Publish the terminal study: which trading platforms the front-runners of callers' calls trade through.
 *
 *   npm run terminals-study     # the study itself (→ .cache/terminals-study.json)
 *   npm run terminals-seed      # → seed/terminals.json, read by /proof and caller cards
 *                               #   + one dated row appended to seed/terminals_history.json (≤120 rows)
 *
 * Only Fomo (gas relayer) and debot_router (on-chain IDL) carry names; the rest are fingerprints (fee wallets and
 * programs) labelled by their address prefix and marked unnamed: a vanity prefix isn't proof of who runs it.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { TERMINALS } from "../src/lib/karma/sources/terminals";

interface StudyNode { address: string; kind: string; traders: number; share_median?: number | null }
interface Study {
  at: string; frontruns: number; sample: number; read: number; traders: number; classified: number; unclassified: number;
  direct: { buys: number; traders: number; share: number; groups: Array<{ label: string; traders: number }> };
  terminals: Array<{ id: string; traders: number; txs: number; callers: number; nodes: StudyNode[] }>;
  recipients: Array<{ address: string; share_median: number | null }>;
  token_recipients: Array<{ address: string; share_median: number | null }>;
  callers: Array<{ caller: string; handle: string | null; buys: number; traders: number; top: Array<{ k: string; traders: number; share: number }> }>;
}

const study = JSON.parse(readFileSync(path.join(process.cwd(), ".cache", "terminals-study.json"), "utf8")) as Study;
const byAddress = new Map(TERMINALS.map((t) => [t.address, t]));
const feeOf = new Map([...study.recipients, ...study.token_recipients].map((r) => [r.address, r.share_median]));

// Study cluster ids (#1, #2…) → the module's terminal ids and names.
const map = new Map<string, { id: string; name: string | null; label: string }>();
for (const t of study.terminals) {
  const known = t.nodes.map((n) => byAddress.get(n.address)).find(Boolean);
  if (!known) continue;
  const label = known.name ?? `unnamed (${known.id.replace(/^term-/, "")}…)`;
  map.set(t.id, { id: known.id, name: known.name, label });
}

// One row per platform: study clusters that turn out to be the same named platform (two GMGN fee setups, two
// Jupiter fee tiers) are summed. Traders add up (a trader is in one cluster); callers take the larger count.
const rows = new Map<string, { id: string; name: string | null; label: string; traders: number; callers: number; fees: number[]; nodes: Study["terminals"][number]["nodes"] }>();
for (const t of study.terminals.filter((x) => map.has(x.id))) {
  const m = map.get(t.id)!;
  const r = rows.get(m.id) ?? { id: m.id, name: m.name, label: m.label, traders: 0, callers: 0, fees: [], nodes: [] };
  r.traders += t.traders;
  r.callers = Math.max(r.callers, t.callers);
  r.fees.push(...t.nodes.map((n) => feeOf.get(n.address)).filter((x): x is number => typeof x === "number"));
  r.nodes.push(...t.nodes);
  rows.set(m.id, r);
}
const terminals = [...rows.values()]
  .map((r) => ({
    id: r.id, name: r.name, label: r.label, traders: r.traders, callers: r.callers,
    fee_pct: r.fees.length ? Math.round(r.fees.sort((a, b) => a - b)[Math.floor(r.fees.length / 2)] * 10000) / 100 : null,
    kind: r.nodes.some((n) => n.kind === "relayer") ? "relayer" : r.nodes.some((n) => n.kind === "fee_wallet") ? "fee wallet" : r.nodes.some((n) => n.kind === "token_fee") ? "token fee" : "program",
    fingerprint: r.nodes.slice(0, 3).map((n) => n.address),
  }))
  .sort((a, b) => b.traders - a.traders);

const callers = study.callers
  .filter((c) => c.traders >= 10)
  .map((c) => {
    const top = c.top.find((x) => x.k !== "unclassified" && map.has(x.k));
    const unclassified = c.top.find((x) => x.k === "unclassified")?.share ?? 0;
    const direct = c.top.find((x) => x.k === "direct")?.share ?? 0;
    return { caller: c.caller, handle: c.handle, traders: c.traders, top: top ? { id: map.get(top.k)!.id, label: map.get(top.k)!.label, share: top.share, traders: top.traders } : null, unclassified, direct };
  });

/** "ata+pswap+sys+tok|jito|p1e6|l200k" → "PumpSwap · Jito tip · CU price ~1e6 µ-lamports · limit 200k". */
const VENUE: Record<string, string> = { pump: "pump.fun", pswap: "PumpSwap", jup: "via Jupiter", okx: "via OKX", orch: "via swap_orchestrator" };
const TIP: Record<string, string> = { jito: "Jito tip", helius: "Helius Sender tip", astralane: "Astralane tip", none: "no tip" };
const readable = (shape: string) => {
  const [progs, tip, price, limit, gas] = shape.split("|");
  const venues = progs.split("+").filter((p) => !["ata", "sys", "tok", "tok22", "memo", "pfee"].includes(p)).map((p) => VENUE[p] ?? p);
  return [
    venues.join(" + ") || progs,
    tip.split("+").map((t) => TIP[t] ?? `${t} tip`).join(" + "),
    price === "p0" ? "no priority fee" : `CU price ~${price.slice(1)} µ-lamports`,
    limit === "l-" ? "default CU limit" : `CU limit ${limit.slice(1)}`,
    ...(gas ? ["gas paid by another wallet"] : []),
  ].join(" · ");
};

// Buy shares out of the sampled, readable front-run buys: classified + direct + unclassified = 1.
const share = (n: number) => Math.round((n / study.read) * 1000) / 1000;
const direct = {
  buys: study.direct.buys,
  traders: study.direct.traders,
  share: share(study.direct.buys),
  groups: study.direct.groups.slice(0, 5).map((g) => ({ label: readable(g.label), shape: g.label, traders: g.traders })),
  group_count: study.direct.groups.length,
};
const out = {
  generated_at: new Date().toISOString(), study_at: study.at, frontruns: study.frontruns, sample: study.sample, classified: study.classified,
  classified_share: share(study.classified), direct, unclassified: share(study.unclassified), unclassified_buys: study.unclassified,
  terminals, callers,
};
writeFileSync(path.join(process.cwd(), "seed", "terminals.json"), JSON.stringify(out, null, 2) + "\n");
console.log(`  ${terminals.length} terminals, ${callers.length} callers → seed/terminals.json`);
console.log(`  classified ${(out.classified_share * 100).toFixed(1)}%  direct ${(direct.share * 100).toFixed(1)}%  unclassified ${(out.unclassified * 100).toFixed(1)}% of ${study.read} buys`);

// History: one dated row per seed, so the platform mix can be tracked over time. Shares are of distinct traders.
const HIST = path.join(process.cwd(), "seed", "terminals_history.json");
type Row = { at: string; sample: number; classified: number; direct: number; unclassified: number; shares: Record<string, number> };
let history: Row[] = [];
if (existsSync(HIST)) {
  try {
    history = JSON.parse(readFileSync(HIST, "utf8")) as Row[];
  } catch {
    history = [];
  }
}
const tShare = (n: number) => Math.round((n / study.traders) * 1000) / 1000;
history.push({
  at: new Date().toISOString(), sample: study.sample, classified: out.classified_share, direct: direct.share, unclassified: out.unclassified,
  shares: { ...Object.fromEntries(terminals.map((t) => [t.id, tShare(t.traders)])), direct: tShare(direct.traders) },
});
writeFileSync(HIST, JSON.stringify(history.slice(-120), null, 2) + "\n");
console.log(`  history: ${Math.min(history.length, 120)} rows → seed/terminals_history.json`);
for (const t of terminals) console.log(`    ${t.label.padEnd(24)} ${String(t.traders).padStart(4)} traders  fee ${t.fee_pct ?? "–"}%`);
