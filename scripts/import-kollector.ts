/**
 * Import one pass of dethective's KOLlector (https://dethective.com/kollector/) over our own handles.
 *
 *   npx tsx scripts/import-kollector.ts <raw.json>      # raw = { handle: search response }, one polite pass
 *
 * Writes seed/kollector.json (x handle → pump.fun / Fomo wallets, with how each was linked) and adds the Fomo
 * wallets to seed/fomo_traders.json as evidence "kollector". Fomo is the link we can't rebuild ourselves: its
 * wallets aren't on any public profile. The pump.fun side we rebuild fresh with scripts/harvest-pump-x.ts; this
 * file is the cross-check. KOLlector's own index is a snapshot (built_at), and its search is the only interface:
 * query our list, gently, not the whole index.
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

interface KWallet { chain: "sol" | "evm"; address: string; proof: string | null }
interface KAccount { platform: "pump" | "fomo"; handle: string | null; x_handle: string | null; x_link: string | null; followers: number | null; profile_url: string | null; wallets: KWallet[] }
interface KResponse { query: string; built_at: string; accounts: KAccount[] }

const ROOT = process.cwd();
const rawPath = process.argv[2];
if (!rawPath) throw new Error("usage: tsx scripts/import-kollector.ts <raw.json>");
const raw = JSON.parse(readFileSync(rawPath, "utf8")) as Record<string, KResponse>;

const accounts: Record<string, Array<{ x_handle: string; platform: string; chain: string; address: string; proof: string | null; x_link: string | null; profile_url: string | null }>> = {};
let builtAt: string | null = null;
for (const [query, r] of Object.entries(raw)) {
  builtAt ??= r.built_at;
  for (const a of r.accounts ?? []) {
    const key = (a.x_handle ?? query).toLowerCase();
    for (const w of a.wallets) {
      const list = (accounts[key] ??= []);
      if (!list.some((x) => x.address === w.address))
        list.push({ x_handle: a.x_handle ?? query, platform: a.platform, chain: w.chain, address: w.address, proof: w.proof, x_link: a.x_link, profile_url: a.profile_url });
    }
  }
}
writeFileSync(
  path.join(ROOT, "seed", "kollector.json"),
  JSON.stringify({ source: "https://dethective.com/kollector/", index_built_at: builtAt, imported_at: new Date().toISOString(), queried: Object.keys(raw).length, accounts }, null, 1) + "\n",
);

// Fomo wallets → fomo_traders.json
const FOMO = path.join(ROOT, "seed", "fomo_traders.json");
const fomo = JSON.parse(readFileSync(FOMO, "utf8")) as { traders: Array<Record<string, unknown> & { wallet: string; evidence: string | null }> };
const byWallet = new Map(fomo.traders.map((t) => [t.wallet, t]));
let added = 0;
let labelled = 0;
for (const r of Object.values(raw))
  for (const a of r.accounts ?? []) {
    if (a.platform !== "fomo") continue;
    for (const w of a.wallets) {
      if (w.chain !== "sol") continue;
      const handle = a.x_handle ?? r.query;
      const prev = byWallet.get(w.address);
      if (prev) {
        if (!prev.evidence) {
          Object.assign(prev, { handle, evidence: "kollector", evidence_url: a.profile_url });
          labelled++;
        }
        continue;
      }
      const t = { wallet: w.address, trades_seen: 0, handle, evidence: "kollector", evidence_url: a.profile_url, followers: a.followers, pump_username: null };
      fomo.traders.push(t);
      byWallet.set(w.address, t);
      added++;
    }
  }
writeFileSync(FOMO, JSON.stringify(fomo, null, 2) + "\n");

const hits = Object.values(raw).filter((r) => r.accounts?.length).length;
const wallets = Object.values(accounts).reduce((n, l) => n + l.length, 0);
console.log(`  ${Object.keys(raw).length} handles queried · ${hits} found · ${wallets} wallets → seed/kollector.json (index built ${builtAt})`);
console.log(`  Fomo: ${added} new wallets, ${labelled} existing ones named → seed/fomo_traders.json`);
