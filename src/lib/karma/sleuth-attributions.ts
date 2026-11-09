import { readCorpus } from "./corpus";

/**
 * Third-party sleuth reports (seed/sleuth_attributions.json).
 *
 * A caller's wallet is confirmed only with first-person proof from the account itself. Addresses in this
 * file are what a named source alleges. `source_verification: VERIFIED` means the account exists on Solana,
 * not that the caller owns it. Prefixes that never resolved to a full address stay notes and are not wallets.
 *
 * Nothing here is merged into confirmed caller wallets, the wallet registry, or the grade.
 */

const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

export type SleuthConfidence = "high" | "medium" | "low";

export interface SleuthFigure {
  label: string;
  /** The source's own figure, shown as theirs. */
  display: string;
  source: string;
}

export interface SleuthCoin {
  ticker: string;
  name?: string;
  /** Null when the source named a ticker and did not give a mint. Never guessed. */
  mint: string | null;
  note?: string;
  map_url?: string;
}

export interface SleuthWallet {
  address: string;
  role: string;
  labels: string[];
  attribution: "third_party";
  /** Always false in this file. First-person proof lives outside it. */
  first_person_proof: false;
  /** The account exists. Not an ownership finding. */
  verification: "address_exists";
  /** Research-pack flag this row was allowed in on. Only VERIFIED full addresses are stored. */
  source_verification: "VERIFIED";
  verification_note: string;
  /**
   * How a diagram prefix became a full address (funding-edge, coin-overlap, …).
   * Absent when the source published the address itself.
   */
  resolution_method?: string | null;
  /**
   * Set only for addresses Karma resolved. Shown instead of treating the address as one the source published.
   */
  resolution_label?: string | null;
}

/** A prefix, or a count, from a diagram. Never a full address. */
export interface SleuthUnresolved {
  prefix: string | null;
  role: string;
  count?: number;
  note: string;
}

export interface SleuthReport {
  id: string;
  entity: string;
  handles: string[];
  source: string;
  source_url: string;
  source_posts?: string[];
  date: string;
  confidence: SleuthConfidence;
  confidence_why: string;
  allegation: string;
  lead_credited?: string;
  /**
   * Reports that share a series are listed together. A report with no series stays on its own page,
   * so a new source does not spill onto every other crew.
   */
  series?: string | null;
  /** What this report says about the others in its series. Free text from the source, or null. */
  series_note: string | null;
  figures: SleuthFigure[];
  coins: SleuthCoin[];
  /** Extra links (maps, posts, write-ups). The label is whatever the file says. */
  links: Array<{ label: string; url: string }>;
  map_urls: string[];
  blog_url: string | null;
  corroboration?: Array<{ source: string; url: string; note: string }>;
  response?: {
    from_accused: null | { handle: string; url: string; text: string; date: string };
    note: string;
    third_party?: Array<{ handle: string; url: string; text: string; date: string }>;
  };
  wallets: SleuthWallet[];
  unresolved: SleuthUnresolved[];
}

export interface SleuthFile {
  generated_at: string;
  legal_note: string;
  rule: string;
  reports: SleuthReport[];
}

/** One line for a coin-page wallet row. Already phrased as the source's allegation. */
export interface SleuthChip {
  source: string;
  source_url: string;
  date: string;
  confidence: SleuthConfidence;
  /** Role phrase without the source name, so a row can say "{source} alleges {label}". */
  label: string;
  entity: string;
  handle: string | null;
}

const ROLE_PHRASE: Record<string, string> = {
  public_wallet: "the public wallet",
  operational_wallet: "an operational wallet",
  linked_serial_deployer: "a linked serial deployer",
  side_wallet: "a side wallet",
  side_wallet_hub: "a side-wallet hub",
  cluster_wallet: "a traced wallet",
};

export const SLEUTH_ROLE: Record<string, string> = {
  public_wallet: "public wallet",
  operational_wallet: "operational wallet",
  linked_serial_deployer: "linked serial deployer",
  side_wallet: "side wallet",
  side_wallet_hub: "side-wallet hub",
  cluster_wallet: "traced wallet",
  cluster_other: "other cluster prefix",
  downstream_cluster: "downstream cluster prefix",
  alleged_dev_funder: "alleged dev funder prefix",
};

let _file: SleuthFile | null = null;

const EVM = /^0x[0-9a-fA-F]{40}$/;

/** Fill arrays a short report can omit, so the page never special-cases a source. */
function normalize(file: SleuthFile): SleuthFile {
  for (const r of file.reports ?? []) {
    r.handles = r.handles ?? [];
    r.figures = r.figures ?? [];
    r.coins = r.coins ?? [];
    r.links = r.links ?? [];
    r.map_urls = r.map_urls ?? [];
    r.wallets = r.wallets ?? [];
    r.unresolved = r.unresolved ?? [];
    if (r.blog_url === undefined) r.blog_url = null;
    if (r.series_note === undefined) r.series_note = null;
  }
  return file;
}

function assertFile(file: SleuthFile): void {
  if (!Array.isArray(file.reports) || file.reports.length === 0) throw new Error("sleuth attributions: no reports");
  for (const r of file.reports) {
    if (!r.source || !r.source_url || !r.allegation) throw new Error(`${r.id ?? r.entity}: a report needs a source, a url, and an allegation`);
    if (!r.allegation.startsWith(`${r.source} alleges`)) throw new Error(`${r.id}: allegation must be phrased as what the source alleges`);
    for (const f of r.figures ?? []) if (f.source !== r.source) throw new Error(`${r.id}: figure is not labeled as ${r.source}'s`);
    for (const c of r.coins ?? []) if (c.mint != null && !ADDRESS.test(c.mint) && !EVM.test(c.mint)) throw new Error(`${r.id}: mint must be a full address or null`);
    const seen = new Set<string>();
    for (const w of r.wallets ?? []) {
      if (w.attribution !== "third_party" || w.first_person_proof !== false) throw new Error(`${r.id}: wallet ${w.address} is not a third-party attribution`);
      if (w.verification !== "address_exists" || w.source_verification !== "VERIFIED") throw new Error(`${r.id}: only VERIFIED full addresses are stored`);
      if (!ADDRESS.test(w.address)) throw new Error(`${r.id}: ${w.address} is not a full address`);
      // The same address may be named by two reports. Twice in one report is a bad row.
      if (seen.has(w.address)) throw new Error(`${r.id}: duplicate address ${w.address}`);
      seen.add(w.address);
    }
    for (const n of r.unresolved ?? []) {
      if (n.prefix != null && (ADDRESS.test(n.prefix) || n.prefix.length > 12)) throw new Error(`${r.id}: unresolved prefix ${n.prefix} looks like an address`);
    }
  }
}

function load(): SleuthFile {
  if (_file) return _file;
  let text: string;
  try {
    text = readCorpus("seed", "sleuth_attributions.json");
  } catch {
    _file = { generated_at: "", legal_note: "", rule: "", reports: [] };
    return _file;
  }
  const file = normalize(JSON.parse(text) as SleuthFile);
  assertFile(file);
  _file = file;
  return _file;
}

export function sleuthFile(): SleuthFile {
  return load();
}

export function sleuthReports(): SleuthReport[] {
  return load().reports;
}

const normHandle = (h: string | null | undefined) => {
  const s = h?.replace(/^@/, "").trim().toLowerCase();
  return s || null;
};

/** Reports that name this wallet, or this handle. A handle match does not make the wallet one of theirs. */
export function reportsFor(wallet: string, handle?: string | null): SleuthReport[] {
  const h = normHandle(handle);
  return sleuthReports().filter((r) => (r.wallets ?? []).some((w) => w.address === wallet) || (h != null && (r.handles ?? []).some((x) => normHandle(x) === h)));
}

/**
 * Other reports that share a series with one of `shown`. A report with no series is not cross-listed,
 * so one source's archive does not land on every caller page.
 */
export function relatedReports(shown: readonly { id: string; series?: string | null }[]): SleuthReport[] {
  const ids = new Set(shown.map((r) => r.id));
  const series = new Set(shown.map((r) => r.series).filter((s): s is string => !!s));
  if (!series.size) return [];
  return sleuthReports().filter((r) => !ids.has(r.id) && !!r.series && series.has(r.series));
}

/** First `limit` items, and the rest. The page uses this so a long crew stays a crew, not a wall. */
export function splitList<T>(items: readonly T[], limit: number): { shown: T[]; rest: T[] } {
  return { shown: items.slice(0, limit), rest: items.slice(limit) };
}

/** Full addresses stored from sleuth reports. Prefixes are not in here. */
export function attributedAddresses(): string[] {
  return sleuthReports().flatMap((r) => (r.wallets ?? []).map((w) => w.address));
}

export function attributedAddressSet(): Set<string> {
  return new Set(attributedAddresses());
}

export function unresolvedNotes(): SleuthUnresolved[] {
  return sleuthReports().flatMap((r) => r.unresolved ?? []);
}

export function roleLabel(role: string): string {
  return SLEUTH_ROLE[role] ?? role.replace(/_/g, " ");
}

/** Maps and write-ups, plus any labeled link on the report. Labels come from the file, not from a source name in code. */
export function reportLinks(r: SleuthReport): Array<{ label: string; url: string }> {
  const out = [...(r.links ?? [])];
  for (const url of r.map_urls ?? []) if (!out.some((l) => l.url === url)) out.push({ label: "map", url });
  if (r.blog_url && !out.some((l) => l.url === r.blog_url)) out.push({ label: "write-up", url: r.blog_url });
  return out;
}

export function reportName(r: SleuthReport): string {
  const h = r.handles[0];
  return h ? `@${h.replace(/^@/, "")}` : r.entity;
}

export function primaryWallet(r: SleuthReport): string | null {
  const wallets = r.wallets ?? [];
  return wallets.find((w) => w.role === "public_wallet")?.address ?? wallets[0]?.address ?? null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Calendar date from YYYY-MM-DD. No clock, so no timezone. */
export function sleuthDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/**
 * Wallets that may be stored or scored as a caller's own.
 *
 * Kept only with first-person proof, and only when the address is not in a sleuth report. A sleuth
 * attribution never counts, even if the caller forces `firstPersonProof`. A prefix never counts.
 * This does not grant confirmation either: proof has to come from outside this file.
 */
export function confirmedCallerWallets(candidates: Array<{ address: string; firstPersonProof: boolean }>): string[] {
  const attributed = attributedAddressSet();
  const out: string[] = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    if (!c.firstPersonProof || attributed.has(c.address) || seen.has(c.address)) continue;
    if (!ADDRESS.test(c.address)) continue;
    seen.add(c.address);
    out.push(c.address);
  }
  return out;
}

/** True only when `confirmedCallerWallets` would keep this address. */
export function isConfirmedCallerWallet(address: string, firstPersonProof: boolean): boolean {
  return confirmedCallerWallets([{ address, firstPersonProof }]).length === 1;
}

function chipFor(r: SleuthReport, w: SleuthWallet): SleuthChip {
  const who = r.handles[0] ? `@${r.handles[0].replace(/^@/, "")}` : r.entity;
  const role = ROLE_PHRASE[w.role] ?? `a ${roleLabel(w.role)}`;
  const how = w.resolution_label ? ` (${w.resolution_label})` : "";
  return {
    source: r.source,
    source_url: r.source_url,
    date: r.date,
    confidence: r.confidence,
    label: `${role} tied to ${who}${how}`,
    entity: r.entity,
    handle: r.handles[0] ?? null,
  };
}

/** Reports that name this mint. A ticker with no mint never matches. */
export function reportsForMint(mint: string): SleuthReport[] {
  return sleuthReports().filter((r) => (r.coins ?? []).some((c) => c.mint === mint));
}

/** Every report that names this address. Two sources can allege the same wallet; neither confirms it. */
export function sleuthChipsFor(address: string): SleuthChip[] {
  const out: SleuthChip[] = [];
  for (const r of sleuthReports()) {
    const w = (r.wallets ?? []).find((x) => x.address === address);
    if (w) out.push(chipFor(r, w));
  }
  return out;
}

export function sleuthChipFor(address: string): SleuthChip | null {
  return sleuthChipsFor(address)[0] ?? null;
}
