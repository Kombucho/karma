import { readCorpus } from "./corpus";

/**
 * Karma's own second-leg study (seed/second_leg_study.json), 21 Nov 2026.
 *
 * A second leg is a later high at least 2× the range low, on pump.fun graduates that dumped and then
 * ranged. The file is a finished export: source, date and method are in it, and nothing here calls the chain.
 *
 * It is Karma's own behavioural read. It is not an allegation, not a confirmed caller wallet, and not a
 * third-party sleuth attribution (those stay in seed/sleuth_attributions.json). It is not a score: a group's
 * figure is the union of coins any member bought, set next to the 56.5% base rate.
 */

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const VERDICTS = ["solid", "suggestive", "noise"] as const;

export type StudyVerdict = (typeof VERDICTS)[number];

export interface StudyMember {
  address: string;
  coins: number;
  second_leg: number;
  funder: string;
  funder_sol: number;
  /** Clock time from the export, Europe/Rome. Shown as written. */
  funded_at: string;
}

export interface StudySplit {
  n: number;
  n_sl: number;
}

export interface StudyGroup {
  id: string;
  title: string;
  date: string;
  /** One sentence: the group, and the union hit rate. */
  line: string;
  related: StudyVerdict;
  second_leg: StudyVerdict;
  summary: string;
  /** Set when every member's first SOL came from the same address. */
  shared_funder: string | null;
  members: StudyMember[];
  coins_entered: string[];
  /** Second-leg coins in the union. The headline rate is this over coins_entered.length. */
  n_second_leg: number;
  p_greater: number;
  early: StudySplit;
  late: StudySplit;
  /** Label-shuffle shares. Only the cluster that was shuffled has this. */
  permutation: { n: number; median_share: number; union_share: number } | null;
  median_buy_frac: number;
}

export interface SecondLegStudy {
  version: 1;
  date: string;
  generated_at: string;
  source: string;
  label: string;
  method: string;
  base: { coins: number; second_leg: number; rate: number };
  overall: {
    recurring_wallets: number;
    uncorrected_p05: number;
    expected_false_positives: number;
    bonferroni: number;
    fdr: number;
    summary: string;
  };
  groups: StudyGroup[];
}

let _file: SecondLegStudy | null = null;
let _byWallet: Map<string, StudyGroup[]> | null = null;
let _byMint: Map<string, StudyGroup[]> | null = null;

function assertFile(file: SecondLegStudy): void {
  if (file.version !== 1) throw new Error("second-leg study: unexpected version");
  if (!file.date || !file.source || !file.method || !file.label) throw new Error("second-leg study: source, date, method and label are required");
  if (file.base.coins !== 501 || file.base.second_leg !== 283) throw new Error("second-leg study: base rate is 283/501");
  if (file.overall.recurring_wallets !== 2372 || file.overall.bonferroni !== 0 || file.overall.fdr !== 0) {
    throw new Error("second-leg study: the overall result is 2,372 wallets, none after correction");
  }
  const seen = new Set<string>();
  for (const g of file.groups) {
    if (!VERDICTS.includes(g.related) || !VERDICTS.includes(g.second_leg)) throw new Error(`${g.id}: verdict must be solid, suggestive or noise`);
    if (g.n_second_leg > g.coins_entered.length || g.n_second_leg < 0) throw new Error(`${g.id}: union count is off`);
    if (g.shared_funder !== null && !ADDRESS.test(g.shared_funder)) throw new Error(`${g.id}: shared funder is not an address`);
    const funders = new Set<string>();
    for (const m of g.members) {
      if (!ADDRESS.test(m.address) || !ADDRESS.test(m.funder)) throw new Error(`${g.id}: ${m.address} is not a full address`);
      if (seen.has(m.address)) throw new Error(`${g.id}: ${m.address} is already in another cluster`);
      seen.add(m.address);
      if (m.second_leg > m.coins || m.coins < 1) throw new Error(`${g.id}: ${m.address} counts are off`);
      funders.add(m.funder);
    }
    if ((funders.size === 1) !== (g.shared_funder !== null)) throw new Error(`${g.id}: shared funder does not match the members`);
    if (g.shared_funder && !funders.has(g.shared_funder)) throw new Error(`${g.id}: shared funder is not the members' funder`);
    for (const mint of g.coins_entered) if (!ADDRESS.test(mint)) throw new Error(`${g.id}: mint ${mint} is not an address`);
  }
  const cluster = file.groups.find((g) => g.id === "cluster_2_midrange_overlap");
  if (!cluster || cluster.members.length !== 10 || cluster.coins_entered.length !== 27 || cluster.n_second_leg !== 21) {
    throw new Error("second-leg study: cluster 2 is 10 wallets, union 21/27");
  }
  if (cluster.related !== "solid" || cluster.second_leg !== "suggestive") throw new Error("second-leg study: cluster 2 is related solid, second-leg suggestive");
  if (!cluster.permutation || cluster.permutation.median_share !== 0.053 || cluster.permutation.union_share !== 0.026) {
    throw new Error("second-leg study: cluster 2 shuffle is 5.3% and 2.6%");
  }
  const shown = [file.label, file.overall.summary, ...file.groups.flatMap((g) => [g.line, g.summary])].join("\n");
  if (shown.includes("87.5") || shown.toLowerCase().includes("picker")) throw new Error("second-leg study: the shown text uses the union rate");
}

function load(): SecondLegStudy {
  if (_file) return _file;
  const file = JSON.parse(readCorpus("seed", "second_leg_study.json")) as SecondLegStudy;
  assertFile(file);
  _file = file;
  return file;
}

export function secondLegStudy(): SecondLegStudy {
  return load();
}

function indexes(): { byWallet: Map<string, StudyGroup[]>; byMint: Map<string, StudyGroup[]> } {
  if (_byWallet && _byMint) return { byWallet: _byWallet, byMint: _byMint };
  const byWallet = new Map<string, StudyGroup[]>();
  const byMint = new Map<string, StudyGroup[]>();
  const add = (map: Map<string, StudyGroup[]>, key: string, g: StudyGroup) => {
    const cur = map.get(key);
    if (cur) {
      if (!cur.includes(g)) cur.push(g);
    } else map.set(key, [g]);
  };
  for (const g of load().groups) {
    for (const m of g.members) {
      add(byWallet, m.address, g);
      add(byWallet, m.funder, g);
    }
    if (g.shared_funder) add(byWallet, g.shared_funder, g);
    for (const mint of g.coins_entered) add(byMint, mint, g);
  }
  _byWallet = byWallet;
  _byMint = byMint;
  return { byWallet, byMint };
}

/** Clusters that bought this mint during its post-dump range. */
export function groupsForMint(mint: string): StudyGroup[] {
  return indexes().byMint.get(mint) ?? [];
}

/** Clusters this address belongs to, or funded. */
export function groupsForWallet(wallet: string): StudyGroup[] {
  return indexes().byWallet.get(wallet) ?? [];
}

export function memberOf(group: StudyGroup, wallet: string): StudyMember | null {
  return group.members.find((m) => m.address === wallet) ?? null;
}

/** "21/27 (77.8%)". One decimal, so 21/27 stays 77.8 and 283/501 stays 56.5. */
export function hitLabel(secondLeg: number, coins: number): string {
  const pct = (Math.round((secondLeg / coins) * 1000) / 10).toFixed(1);
  return `${secondLeg}/${coins} (${pct}%)`;
}

/** The figure the page leads with: the union, never a median of the members. */
export function groupRate(group: StudyGroup): string {
  return hitLabel(group.n_second_leg, group.coins_entered.length);
}

/** This wallet's own coins, labeled so it cannot be read as the group's rate. */
export function ownRecord(member: StudyMember): string {
  return `${member.second_leg}/${member.coins}`;
}

/** Every sentence the page shows, for the tests that keep the wording honest. */
export function shownText(): string {
  const s = load();
  return [s.label, s.method, s.overall.summary, ...s.groups.flatMap((g) => [g.line, g.summary, groupRate(g)])].join("\n");
}
