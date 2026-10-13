/**
 * Dev Karma, step 2: the bundle axis. For every dev in seed/dev_sample.json, run the launch check on their
 * latest settled launches (DEV_PRIORS.bundleChecks), then fit p and tau for "other wallets ended the creation
 * block with ≥ bundleShare% of supply" the same way as the dump axis. Every check is stored (wallet_facts
 * launch:<mint>), so this also warms live dev cards.
 *
 *   npm run dev-calibrate-bundles
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const FILE = path.join(process.cwd(), "seed", "dev_sample.json");

async function main() {
  const { SolanaRpc } = await import("../src/lib/karma/sources/solana");
  const { MemoryCache } = await import("../src/lib/karma/cache");
  const { getLaunchCheck } = await import("../src/lib/karma/sources/launch-check");
  const { DEV_PRIORS } = await import("../src/lib/karma/scoring.config");
  const cache = new MemoryCache();
  const rpc = SolanaRpc.fromEnv(cache);
  const sample = JSON.parse(await readFile(FILE, "utf8"));

  let done = 0;
  for (const dev of sample.devs) {
    // Same rule as live Dev Karma: bundling is known once the 2-minute window after launch has closed.
    const todo = dev.detail.filter((l: { created: number }) => Date.now() / 1000 - l.created >= 180).sort((a: { created: number }, b: { created: number }) => b.created - a.created).slice(0, DEV_PRIORS.bundleChecks);
    for (const l of todo) {
      if (l.bundled !== undefined && l.bundled !== null) continue;
      const lc = await getLaunchCheck(rpc, l.mint, cache).catch((e: Error) => (console.log(`  ${l.mint.slice(0, 8)} failed: ${e.message.slice(0, 80)}`), null));
      l.block0_others_pct = lc?.creation ? lc.others_pct : null;
      l.bundled = lc?.creation ? lc.others_pct >= DEV_PRIORS.bundleShare : null;
      done++;
      console.log(`  [${done}] ${dev.wallet.slice(0, 8)} ${l.mint.slice(0, 8)} block-0 others ${l.block0_others_pct?.toFixed(1) ?? "n/e"}%`);
      if (done % 10 === 0) await writeFile(FILE, JSON.stringify(sample, null, 2));
    }
  }

  const rows = sample.devs
    .map((d: { detail: { bundled?: boolean | null }[] }) => {
      const c = d.detail.filter((l) => l.bundled === true || l.bundled === false);
      return { n: c.length, k: c.filter((l) => l.bundled).length };
    })
    .filter((x: { n: number }) => x.n >= 2);
  const N = rows.reduce((a: number, x: { n: number }) => a + x.n, 0);
  const K = rows.reduce((a: number, x: { k: number }) => a + x.k, 0);
  const p = N ? K / N : 0;
  const rates = rows.map((x: { n: number; k: number }) => x.k / x.n);
  const mean = rates.reduce((a: number, x: number) => a + x, 0) / Math.max(rates.length, 1);
  const variance = rates.reduce((a: number, x: number) => a + (x - mean) ** 2, 0) / Math.max(rates.length - 1, 1);
  const noise = rows.reduce((a: number, x: { n: number }) => a + (p * (1 - p)) / x.n, 0) / Math.max(rows.length, 1);
  const tau = Math.sqrt(Math.max(0, variance - noise));
  sample.bundle_prior = { devs: rows.length, launches: N, bundled: K, p: +p.toFixed(3), tau: +tau.toFixed(3) };
  await writeFile(FILE, JSON.stringify(sample, null, 2));
  console.log(`\n  bundle prior: p=${sample.bundle_prior.p} tau=${sample.bundle_prior.tau} (${rows.length} devs, ${N} checked launches, ${K} bundled)`);
}

main().catch((e) => { console.error(e); process.exit(1); });
