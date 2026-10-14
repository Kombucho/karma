/**
 * The trenchers snapshot: everyone on pump.fun's top PnL boards, graded.
 *
 *   npm run trenches            # → seed/trenches.json (read by /trenches), written every 10 wallets
 *   TRENCHES_MAX=50 npm run trenches
 *
 * Making money and being safe to follow are different things. For each board wallet (seed/pnl_leaderboard_harvest.json,
 * richest first): its pump.fun profile (handle, avatar, followers), its trading style (engine/fingerprint.ts, kept in
 * memory as style:<wallet>), and a Karma grade: as a caller when it posts callouts (the corpus file or the stored live
 * report), else graded on its own buys (scoreCallouts' apes path), stored like a live lookup so its card shows it.
 * Resumable: a wallet already in the output with a grade and a style is kept, not re-read.
 */

import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { FileCache } from "../src/lib/karma/cache";
import { scoreCallouts } from "../src/lib/karma/callouts";
import { getStoredCallerReport, putStoredCallerReport } from "../src/lib/karma/caller-store";
import { fingerprintWallet } from "../src/lib/karma/engine/fingerprint";
import { rememberStyle } from "../src/lib/karma/holders-now";
import { fetchPumpProfile } from "../src/lib/karma/sources/pump-profile";
import { tradesOnFomo } from "../src/lib/karma/data";
import { db } from "../src/lib/karma/db";

for (const f of [".env.local", ".env"]) {
  try { process.loadEnvFile(f); } catch {}
}

const ROOT = process.cwd();
const OUT = path.join(ROOT, "seed", "trenches.json");
const MAX = Number(process.env.TRENCHES_MAX ?? 400);

interface Person {
  wallet: string;
  handle: string | null;
  avatar_url: string | null;
  pnl_usd: number;
  boards: string[];
  grade: string | null;
  karma: number | null;
  kind: "caller" | "trader" | null;
  style: string | null;
  platform: string | null;
  followers: number | null;
}

interface Harvest { wallets: Array<{ wallet: string; username: string | null; xUsername: string | null; boards: string[]; best_pnl_usd: number }> }
interface Report { kind?: string; trust?: { grade: string; karma: number } | null; venue?: string }

function corpusReport(wallet: string): Report | null {
  try {
    return JSON.parse(readFileSync(path.join(ROOT, "validation", `${wallet}.json`), "utf8")) as Report;
  } catch {
    return null;
  }
}

async function main() {
  const harvest = JSON.parse(readFileSync(path.join(ROOT, "seed", "pnl_leaderboard_harvest.json"), "utf8")) as Harvest;
  const prev = (() => { try { return JSON.parse(readFileSync(OUT, "utf8")) as { people: Person[] }; } catch { return { people: [] as Person[] }; } })();
  const kept = new Map(prev.people.map((p) => [p.wallet, p]));
  const cache = new FileCache();
  const wallets = harvest.wallets.slice().sort((a, b) => b.best_pnl_usd - a.best_pnl_usd).slice(0, MAX);
  const people = new Map<string, Person>();
  // The file for the repo, and the store so /trenches updates while the run is still going.
  const write = async () => {
    const snap = { generated_at: new Date().toISOString(), people: [...people.values()].sort((a, b) => b.pnl_usd - a.pnl_usd) };
    writeFileSync(OUT, JSON.stringify(snap, null, 2) + "\n");
    await db()?.from("wallet_facts").upsert({ key: "trenches:latest", v: snap, exp: null, updated_at: snap.generated_at }, { onConflict: "key" });
  };

  for (const [i, w] of wallets.entries()) {
    const old = kept.get(w.wallet);
    if (old && old.style && (old.grade || old.kind === null)) {
      people.set(w.wallet, { ...old, pnl_usd: w.best_pnl_usd, boards: w.boards });
      continue;
    }
    const profile = await fetchPumpProfile(w.wallet).catch(() => null);

    // The grade: the corpus file, then a stored live report, else grade the wallet now (callouts, or its buys).
    let report: Report | null = corpusReport(w.wallet) ?? ((await getStoredCallerReport(w.wallet).catch(() => null)) as Report | null);
    if (!report?.trust) {
      const fresh = await scoreCallouts(w.wallet, { cache, priorIdentity: profile }).catch((e: Error) => {
        console.log(`    ${w.wallet.slice(0, 8)} grading failed: ${e.message.slice(0, 80)}`);
        return null;
      });
      if (fresh) {
        await putStoredCallerReport(fresh).catch(() => false);
        report = fresh as unknown as Report;
      }
    }

    const read = await fingerprintWallet(w.wallet, cache, Math.floor(Date.now() / 1000)).catch(() => null);
    if (read) await rememberStyle(read).catch(() => undefined);

    const p: Person = {
      wallet: w.wallet,
      handle: profile?.x_username ?? w.xUsername ?? profile?.x_in_bio ?? profile?.username ?? w.username ?? null,
      avatar_url: profile?.avatar_url ?? null,
      pnl_usd: w.best_pnl_usd,
      boards: w.boards,
      grade: report?.trust?.grade ?? null,
      karma: report?.trust?.karma ?? null,
      kind: report?.trust ? (report.kind === "apes" ? "trader" : "caller") : null,
      style: read && read.klass !== "no-data" ? read.klass : null,
      platform: report?.venue === "fomo" || tradesOnFomo(w.wallet) ? "Fomo" : null,
      followers: profile?.followers ?? null,
    };
    people.set(w.wallet, p);
    console.log(`  [${i + 1}/${wallets.length}] ${(p.handle ?? w.wallet.slice(0, 8)).padEnd(20)} $${Math.round(p.pnl_usd).toLocaleString().padStart(9)}  ${p.grade ?? "–"} ${p.kind ?? ""} ${p.style ?? ""}`);
    if ((i + 1) % 10 === 0) await write();
  }
  await write();
  const graded = [...people.values()].filter((p) => p.grade).length;
  console.log(`\n  ${people.size} traders, ${graded} graded → ${OUT}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
