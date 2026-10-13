/**
 * Callout-first Karma scorer.
 *
 * Starts from the wallet's public pump.fun callouts, not a transaction scan.
 * A callout IS the signal — it's when followers learned about the token, so
 * `calloutPrice` is the follower's real entry with zero simulation.
 *
 * Price model (maximise coverage, best-effort precision):
 *   - PRIMARY (every token, every chain, free): the pump.fun callout payload itself.
 *       maxMultiplier → copy_peak_multiple (peak ÷ entry)
 *       multiple      → settled return proxy (current ÷ entry; valid once callout > 24h old)
 *       multiple/maxMultiplier − 1 → drop from peak (the rug signal)
 *   - ENRICHMENT (Solana via Dexscreener+GeckoTerminal; EVM via GeckoTerminal robinhood):
 *       precise price@(callout+24h) and true 24h max-drop-from-peak, when the token
 *       resolves on an indexer. Overrides the pump.fun proxy and flips price_source.
 *
 * Each token records `price_source: "geckoterminal" | "pumpfun"` so precision is auditable.
 *
 * Usage:
 *   npm run score-callouts                    # all wallets in seed/kols.json
 *   npm run score-callouts -- @Chairman_DN   # single handle
 *   npm run score-callouts -- Be24G...       # single wallet address
 *   npm run score-callouts -- --full         # re-fetch every wallet (picks up new callouts)
 *   npm run score-callouts -- --new          # only wallets never scored (what `npm run daily` uses)
 *
 * Output: validation/<wallet>.json (trust-v3 applied). The scoring itself lives in src/lib/karma/callouts.ts,
 * shared with the live route that scores any wallet a visitor looks up.
 */

import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { FileCache } from "../src/lib/karma/cache";
import { aggregate } from "../src/lib/karma/engine/rules";
import { fetchSolPrice, needsRescore, scoreCallouts, type Scored } from "../src/lib/karma/callouts";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const ROOT = process.cwd();
const VALIDATION_DIR = path.join(ROOT, "validation");
const KOLS_PATH = path.join(ROOT, "seed", "kols.json");

/** A --full sweep skips wallets re-scored this recently, so a restarted sweep picks up where it stopped. */
const FULL_FRESH_HOURS = 36;

interface Kol { handle: string | null; display_name: string; wallet_address: string; source_url: string; }

// ── formatting ────────────────────────────────────────────────────────────────

const pct = (x: number | null) => (x === null ? "–" : `${x >= 0 ? "+" : ""}${(x * 100).toFixed(0)}%`);

function printSummary(rows: Array<{ handle: string | null; wallet: string; score: ReturnType<typeof aggregate> }>) {
  const head = ["HANDLE", "n", "HIT%", "MEDIAN", "DUMPS", "RUGS", "GRADE", "CONF"];
  const w = [20, 3, 6, 8, 5, 5, 18, 6];
  const fmt = (c: string[]) => c.map((x, i) => (i === 0 || i === 6 ? x.padEnd(w[i]) : x.padStart(w[i]))).join("  ");
  const order = { S: 0, A: 1, B: 2, C: 3, D: 4, F: 5 } as Record<string, number>;
  rows.sort((a, b) => {
    const ga = a.score.grade ? order[a.score.grade] : 9;
    const gb = b.score.grade ? order[b.score.grade] : 9;
    return ga - gb || (b.score.follower_hit_rate ?? 0) - (a.score.follower_hit_rate ?? 0);
  });
  console.log(`\n${fmt(head)}`);
  for (const r of rows) {
    const s = r.score;
    console.log(fmt([
      `@${r.handle ?? r.wallet.slice(0, 8) + "…"}`.slice(0, 20),
      String(s.n_tokens),
      pct(s.follower_hit_rate),
      pct(s.median_copy_return),
      String(s.dumps),
      String(s.rugs),
      s.unproven ? "UNPROVEN" : `${s.grade} ${s.title}`,
      s.confidence,
    ]));
  }
}

// ── main ──────────────────────────────────────────────────────────────────────

async function main() {
  // --full re-fetches every wallet's callouts: incremental runs never see calls made since the last pass.
  const full = process.argv.includes("--full");
  const arg = process.argv.slice(2).find((a) => !a.startsWith("--"));
  const kols = JSON.parse(await readFile(KOLS_PATH, "utf8")) as Kol[];

  let targets: Array<{ wallet: string; handle: string | null; source_url: string }>;
  if (arg) {
    const input = arg.replace(/^@/, "");
    const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
    const kol = BASE58.test(input)
      ? kols.find((k) => k.wallet_address === input) ?? { wallet_address: input, handle: null, source_url: "" }
      : kols.find((k) => k.handle?.toLowerCase() === input.toLowerCase());
    if (!kol) { console.error(`"${arg}" not found`); process.exit(1); }
    targets = [{ wallet: (kol as Kol).wallet_address, handle: (kol as Kol).handle ?? null, source_url: (kol as Kol).source_url ?? "" }];
  } else {
    targets = kols.map((k) => ({ wallet: k.wallet_address, handle: k.handle, source_url: k.source_url }));
  }

  const cache = new FileCache();
  const now = Math.floor(Date.now() / 1000);
  await mkdir(VALIDATION_DIR, { recursive: true });
  const solPrice = await fetchSolPrice();
  const incremental = !arg && !full; // single-wallet and --full runs always re-score; plain full runs converge

  const summary: Array<{ handle: string | null; wallet: string; score: ReturnType<typeof aggregate> }> = [];

  type Target = { wallet: string; handle: string | null; source_url: string };

  const readReport = (wallet: string) =>
    readFile(path.join(VALIDATION_DIR, `${wallet}.json`), "utf8").then((s) => JSON.parse(s), () => null);

  /** The stored score when it's still current (same staleness rule as the live route), else null. */
  const doneOnCurrentModel = async (wallet: string) => {
    const d = await readReport(wallet);
    return d && !needsRescore({ ...d, computed_at: now }, now) ? d.score : null;
  };

  // Score one wallet. Returns "done" (scored or genuine no-caller) or "failed" (transient — retry).
  async function scoreOne({ wallet, handle, source_url }: Target): Promise<"done" | "failed"> {
    console.log(`\nKarma · ${wallet}${handle ? ` (@${handle})` : ""}`);
    if (source_url) console.log(`  source: ${source_url}`);
    const before = await readReport(wallet);
    const prior = (before?.tokens ?? []) as Scored[];
    let report;
    try {
      // Settled calls never change, so only --full re-prices them; everything else prices new calls only.
      report = await scoreCallouts(wallet, { handle, prior, cache, now, solPrice, reuseSettled: !full, callsOnly: true, priorIdentity: before?.identity ?? null, log: (l) => console.log(l) });
    } catch (e) {
      // Network drop or indexer outage mid-wallet: retry the whole wallet in a later pass, never half-write it.
      console.log(`  failed: ${(e as Error).message}`);
      return "failed";
    }
    await writeFile(path.join(VALIDATION_DIR, `${wallet}.json`), JSON.stringify(report, null, 2));
    const score = report.score;
    const badge = report.trust ? `GRADE ${report.trust.grade} · ${report.trust.karma}/100` : report.tokens.length ? `too thin (n=${score.n_tokens})` : "no callouts — not a caller";
    console.log(`  ${badge}`);
    summary.push({ handle, wallet, score });
    return "done";
  }

  // Build the work queue: skip wallets already scored on the current model (fold their
  // existing score into the summary), so re-runs only touch missing/stale/failed wallets.
  let queue: Target[] = [];
  for (const t of targets) {
    // --full resumes: a wallet re-scored in the last FULL_FRESH_HOURS already holds this sweep's callouts.
    if (full) {
      const fresh = await stat(path.join(VALIDATION_DIR, `${t.wallet}.json`)).then((st) => Date.now() - st.mtimeMs < FULL_FRESH_HOURS * 3600_000, () => false);
      const existing = fresh ? await doneOnCurrentModel(t.wallet) : null;
      if (existing) { summary.push({ handle: t.handle, wallet: t.wallet, score: existing }); continue; }
    }
    if (incremental) {
      const existing = await doneOnCurrentModel(t.wallet);
      if (existing) { summary.push({ handle: t.handle, wallet: t.wallet, score: existing }); continue; }
    }
    queue.push(t);
  }
  // Wallets never scored first (today's harvest), then the ones with calls waiting to settle.
  const isNew = new Map(await Promise.all(queue.map(async (t) => [t.wallet, !(await readReport(t.wallet))] as const)));
  queue.sort((a, b) => Number(isNew.get(b.wallet)) - Number(isNew.get(a.wallet)));
  // --new: only wallets never scored. The daily run uses it; known wallets refresh when someone opens them.
  if (process.argv.includes("--new")) queue = queue.filter((t) => isNew.get(t.wallet));
  console.log(`\n${queue.length} to score · ${targets.length - queue.length} already on corrected model`);

  // Retry transient (rate-limit) failures in cooldown passes until none remain.
  for (let pass = 1; pass <= 8 && queue.length; pass++) {
    console.log(`\n${"━".repeat(60)}\n  PASS ${pass} — ${queue.length} wallets\n${"━".repeat(60)}`);
    const failed: Target[] = [];
    for (const t of queue) {
      if ((await scoreOne(t)) === "failed") failed.push(t);
    }
    queue = failed;
    if (queue.length) {
      console.log(`\n  ${queue.length} transient failures — cooling down 60s before pass ${pass + 1}`);
      await new Promise((r) => setTimeout(r, 60_000));
    }
  }
  if (queue.length) {
    console.log(`\n  ⚠ ${queue.length} wallets still failing after 8 passes: ${queue.map((t) => t.handle ?? t.wallet.slice(0, 8)).join(", ")}`);
  }

  if (summary.length > 1) printSummary(summary);
}

main().catch((e) => { console.error(e); process.exit(1); });
