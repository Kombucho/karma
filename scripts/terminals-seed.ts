/**
 * Publish the terminal study: which trading platforms the front-runners of callers' calls trade through.
 *
 *   npm run terminals-study     # the study itself (→ .cache/terminals-study.json)
 *   npm run terminals-seed      # → seed/terminals.json, read by /proof and caller cards
 *
 * Only Fomo (gas relayer) and debot_router (on-chain IDL) carry names; the rest are fingerprints (fee wallets and
 * programs) labelled by their address prefix and marked unnamed: a vanity prefix isn't proof of who runs it.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { TERMINALS } from "../src/lib/karma/sources/terminals";

interface StudyNode { address: string; kind: string; traders: number; share_median?: number | null }
interface Study {
  at: string; frontruns: number; sample: number; classified: number;
  terminals: Array<{ id: string; traders: number; txs: number; callers: number; nodes: StudyNode[] }>;
  recipients: Array<{ address: string; share_median: number | null }>;
  callers: Array<{ caller: string; handle: string | null; buys: number; traders: number; top: Array<{ k: string; traders: number; share: number }> }>;
}

const study = JSON.parse(readFileSync(path.join(process.cwd(), ".cache", "terminals-study.json"), "utf8")) as Study;
const byAddress = new Map(TERMINALS.map((t) => [t.address, t]));
const feeOf = new Map(study.recipients.map((r) => [r.address, r.share_median]));

// Study cluster ids (#1, #2…) → the module's terminal ids and names.
const map = new Map<string, { id: string; name: string | null; label: string }>();
for (const t of study.terminals) {
  const known = t.nodes.map((n) => byAddress.get(n.address)).find(Boolean);
  if (!known) continue;
  const label = known.name ?? `unnamed (${known.id.replace(/^term-/, "")}…)`;
  map.set(t.id, { id: known.id, name: known.name, label });
}

const terminals = [...new Map(
  study.terminals.filter((t) => map.has(t.id)).map((t) => {
    const m = map.get(t.id)!;
    const fees = t.nodes.map((n) => feeOf.get(n.address)).filter((x): x is number => typeof x === "number");
    return [m.id, {
      id: m.id, name: m.name, label: m.label, traders: t.traders, callers: t.callers,
      fee_pct: fees.length ? Math.round(fees.sort((a, b) => a - b)[Math.floor(fees.length / 2)] * 10000) / 100 : null,
      kind: t.nodes.some((n) => n.kind === "relayer") ? "relayer" : t.nodes.some((n) => n.kind === "fee_wallet") ? "fee wallet" : "program",
      fingerprint: t.nodes.slice(0, 3).map((n) => n.address),
    }];
  }),
).values()].sort((a, b) => b.traders - a.traders);

const callers = study.callers
  .filter((c) => c.traders >= 10)
  .map((c) => {
    const top = c.top.find((x) => x.k !== "unclassified" && map.has(x.k));
    const unclassified = c.top.find((x) => x.k === "unclassified")?.share ?? 0;
    return { caller: c.caller, handle: c.handle, traders: c.traders, top: top ? { id: map.get(top.k)!.id, label: map.get(top.k)!.label, share: top.share, traders: top.traders } : null, unclassified };
  });

const out = { generated_at: new Date().toISOString(), study_at: study.at, frontruns: study.frontruns, sample: study.sample, classified: study.classified, terminals, callers };
writeFileSync(path.join(process.cwd(), "seed", "terminals.json"), JSON.stringify(out, null, 2) + "\n");
console.log(`  ${terminals.length} terminals, ${callers.length} callers → seed/terminals.json`);
for (const t of terminals) console.log(`    ${t.label.padEnd(24)} ${String(t.traders).padStart(4)} traders  fee ${t.fee_pct ?? "–"}%`);
