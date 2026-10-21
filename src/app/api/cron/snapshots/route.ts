import { rollupPlatforms } from "@/lib/karma/platform-memory";
import { db } from "@/lib/karma/db";
import { recordBook, snapshotTopHolders } from "@/lib/karma/holders-now";
import { evmBookSnapshot } from "@/lib/karma/sources/evm-entry";
import { serverCache, serverRpc } from "@/lib/karma/registry";
import { pumpFunCoin, pumpFunHolderCount } from "@/lib/karma/sources/pumpfun";

/**
 * Holder-history snapshotter: a light top-holder snapshot (four RPC calls, no full scan) for every Solana and EVM coin
 * looked at in the last week, so the coin page's "since last look" diff has history even when nobody visits.
 * Coins: mints scanned in the last 7 days plus mints whose snapshot row moved in the last 7 days, newest first.
 * The hourly gate lives in the write itself, so running this more often than hourly just skips.
 *
 * Self-bounding like the warm cron: a wall-clock deadline stops the loop before Vercel's 300s limit.
 * Secured by CRON_SECRET when set.
 */
export const dynamic = "force-dynamic";

const DEADLINE_MS = 260_000; // stop well before the 300s ceiling
const WINDOW_DAYS = 7;
const MAX_COINS = 1000;
/** Coins snapshotted at once: the RPC client rate-limits underneath, this just keeps the pipe full. */
const PARALLEL = 4;
const SOLANA_MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM_MINT = /^0x[0-9a-fA-F]{40}$/;

async function coinsToSnapshot(): Promise<string[]> {
  const c = db();
  if (!c) return [];
  const since = new Date(Date.now() - WINDOW_DAYS * 86_400_000).toISOString();
  const [scans, snaps] = await Promise.all([
    c.from("coin_scans").select("mint, updated_at").gte("updated_at", since).order("updated_at", { ascending: false }).limit(MAX_COINS),
    c.from("wallet_facts").select("key, updated_at").like("key", "snap:%").gte("updated_at", since).order("updated_at", { ascending: false }).limit(MAX_COINS),
  ]);
  const rows: Array<{ mint: string; t: number }> = [
    ...(scans.data ?? []).map((r) => ({ mint: String(r.mint), t: Date.parse(String(r.updated_at)) })),
    ...(snaps.data ?? []).map((r) => ({ mint: String(r.key).slice("snap:".length), t: Date.parse(String(r.updated_at)) })),
  ];
  rows.sort((a, b) => b.t - a.t);
  const seen = new Set<string>();
  for (const r of rows) if (SOLANA_MINT.test(r.mint) || EVM_MINT.test(r.mint)) seen.add(r.mint);
  return [...seen];
}

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }

  const started = Date.now();
  const deadline = started + DEADLINE_MS;
  const mints = await coinsToSnapshot();
  let snapped = 0;
  let skipped = 0;
  let failed = 0;
  let noHolders = 0; // dead or tiny coins: every top account is a pool or vault, nobody to record
  let reached = 0;

  for (let i = 0; i < mints.length; i += PARALLEL) {
    if (Date.now() > deadline) break;
    const batch = mints.slice(i, i + PARALLEL);
    reached += batch.length;
    await Promise.all(
      batch.map(async (mint) => {
        try {
          if (EVM_MINT.test(mint)) {
            // EVM: the chain's indexed book, contracts dropped (sources/evm-entry.ts), same store and timeline.
            const book = await evmBookSnapshot(mint, serverCache);
            const status = book ? await recordBook(mint, book.pairs, Math.floor(Date.now() / 1000), { n: book.n, launch_t: book.launch_t }) : "empty";
            if (status === "written") snapped++;
            else if (status === "skipped") skipped++;
            else if (status === "empty") noHolders++;
            else failed++;
            return;
          }
          // Holder count and launch time ride along for the coin timeline (pump.fun coins; null elsewhere).
          const coin = await pumpFunCoin(mint, serverCache).catch(() => null);
          const n = await pumpFunHolderCount(mint, !!coin);
          const launch_t = coin?.created_ms ? Math.floor(coin.created_ms / 1000) : null;
          const { status } = await snapshotTopHolders(serverRpc, mint, Math.floor(Date.now() / 1000), { n, launch_t });
          if (status === "written") snapped++;
          else if (status === "skipped") skipped++;
          else if (status === "empty") noHolders++;
          else failed++;
        } catch {
          failed++;
        }
      }),
    );
  }

  // Roll every wallet's platform tally into today's row (platform memory → /proof).
  const platforms = await rollupPlatforms().catch(() => null);

  return Response.json({
    platform_wallets: platforms?.wallets ?? null,
    snapped,
    skipped,
    failed,
    no_holders: noHolders,
    coins_considered: mints.length,
    not_reached: mints.length - reached,
    deadline_hit: Date.now() > deadline,
    seconds: Math.round((Date.now() - started) / 1000),
  });
}
