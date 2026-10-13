import type { KV } from "./cache";
import { getLeaderboard, identityFor, type BoardRow } from "./data";
import { getStoredBoardReportsFor } from "./caller-store";
import { rowFromReport } from "./board";
import { PUMP_HEADERS } from "./sources/pumpfun";

/**
 * Who called this coin on pump.fun, and what their record says. The question people paste a CA to answer is
 * "should I trust whoever sent me this", which no holder read can settle; the caller's own Karma can.
 *
 * pump.fun's `callout/coin/{mint}` lists every public callout on the coin. Each caller is matched to the
 * newest record we hold (the committed board, overlaid with live-scored lookups). Callers we have never scored
 * come back `scored: false`, and the page scores a few of them in the background, so the panel fills in as
 * people use it.
 */

export interface CoinCaller {
  wallet: string;
  handle: string | null;
  /** Unix seconds of their callout. */
  at: number;
  /** USD market cap when they called it. */
  mcap_usd: number | null;
  /** Price now and at the peak since the call, as a multiple of the call price. */
  multiple: number | null;
  max_multiple: number | null;
  thesis: string | null;
  scored: boolean;
  karma: number | null;
  grade: string | null;
  title: string | null;
  calls: number;
}

interface PumpCoinCallout {
  userId: string;
  createdAt: number;
  marketCap?: number | null;
  multiple?: number | null;
  maxMultiplier?: number | null;
  thesis?: string | null;
}

const PAGE = 100;
const MAX_PAGES = 3;

async function fetchCoinCallouts(mint: string): Promise<PumpCoinCallout[] | null> {
  const all: PumpCoinCallout[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await fetch(`https://frontend-api-v3.pump.fun/callout/coin/${mint}?limit=${PAGE}&offset=${page * PAGE}`, {
      headers: PUMP_HEADERS,
      signal: AbortSignal.timeout(8000),
    }).catch(() => null);
    if (!res?.ok) return page === 0 ? null : all;
    const batch = ((await res.json().catch(() => ({}))) as { callouts?: PumpCoinCallout[] }).callouts ?? [];
    all.push(...batch);
    if (batch.length < PAGE) break;
  }
  return all;
}

export async function coinCallers(mint: string, cache: KV): Promise<{ total: number; callers: CoinCaller[] } | null> {
  const key = `coincallers:${mint}`;
  const hit = await cache.get<{ total: number; callers: CoinCaller[] }>(key);
  if (hit) return hit;

  const raw = await fetchCoinCallouts(mint);
  if (!raw) return null;

  // One entry per caller: their first call on this coin is the one that matters.
  const first = new Map<string, PumpCoinCallout>();
  for (const c of raw) {
    if (!c.userId) continue;
    const prev = first.get(c.userId);
    if (!prev || c.createdAt < prev.createdAt) first.set(c.userId, c);
  }
  const wallets = [...first.keys()];

  const board = getLeaderboard();
  const fileRows = new Map<string, BoardRow>([...board.highest, ...board.shame, ...board.unproven].map((r) => [r.wallet, r]));
  const live = await getStoredBoardReportsFor(wallets);

  const callers: CoinCaller[] = wallets.map((w) => {
    const c = first.get(w)!;
    const file = fileRows.get(w);
    const stored = live.get(w);
    const row = stored && (!file || (stored.computed_at ?? 0) > (file.computed_at ?? 0)) ? rowFromReport(stored) : file ?? null;
    return {
      wallet: w,
      handle: row?.handle ?? identityFor(w)?.handle ?? null,
      at: Math.floor(c.createdAt / 1000),
      mcap_usd: typeof c.marketCap === "number" ? c.marketCap : null,
      multiple: typeof c.multiple === "number" ? c.multiple : null,
      max_multiple: typeof c.maxMultiplier === "number" ? c.maxMultiplier : null,
      thesis: c.thesis?.trim() || null,
      scored: row !== null,
      karma: row?.karma ?? null,
      grade: row?.grade ?? null,
      title: row?.title ?? null,
      calls: row?.n ?? 0,
    };
  });
  callers.sort((a, b) => a.at - b.at);

  const result = { total: callers.length, callers };
  await cache.set(key, result, 60);
  return result;
}
