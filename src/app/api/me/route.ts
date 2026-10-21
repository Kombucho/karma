import { cookies } from "next/headers";
import { SESSION_COOKIE, readSession } from "@/lib/karma/access";
import { CREDIT_USD, creditsOf } from "@/lib/karma/credits";
import { checksOf, mcapNow, type Check } from "@/lib/karma/checks";
import { FEE, STAKE, intervalFor, simulate, type Trade } from "@/lib/karma/trader";
import { pumpFunCandles, pumpFunLaunch } from "@/lib/karma/sources/pumpfun";
import { MINUTE_15, getCandles, type Timeframe } from "@/lib/karma/sources/geckoterminal";
import { resolveTopPool } from "@/lib/karma/sources/ta";
import { gmgnKline, type GmgnResolution } from "@/lib/karma/sources/gmgn";
import { serverCache } from "@/lib/karma/registry";
import { allow, tooMany } from "@/lib/karma/throttle";

/**
 * The signed-in wallet's profile: credits left, the coins it checked, and per coin a $100 human trade from the moment
 * Karma checked it (lib/karma/trader.ts) with its peak and its price now. No totals: on 398 scanned coins (21 Oct 2026)
 * flagged and passed coins traded the same, so a "Karma saved you $X" sum would be noise.
 */
export const dynamic = "force-dynamic";

/** Coins traded per request: the newest ones. */
const PRICED = 40;

const GMGN_RES: Array<[number, GmgnResolution, number]> = [[8 * 3600, "1m", 60], [40 * 3600, "5m", 300], [5 * 86400, "15m", 900], [20 * 86400, "1h", 3600], [Infinity, "4h", 14400]];
const HOUR: Timeframe = { timeframe: "hour", aggregate: 1, seconds: 3600 };

/**
 * The trade on one check, from the first price series that reaches back to it: pump.fun's own candles (pump coins,
 * free), GeckoTerminal's (any Solana pool, free), GMGN's (anything it tracks; paced, so `gmgn.left` per request), and
 * last the market cap then against now (no path, so no take-profit or stop: it reads as still holding).
 */
async function tradeOf(c: Check, now: number, gmgn: { left: number }): Promise<Trade | null> {
  const sol = !c.mint.startsWith("0x");
  const launch = c.mint.endsWith("pump") ? await pumpFunLaunch(c.mint, serverCache).catch(() => null) : null;
  if (launch) {
    const t = simulate(await pumpFunCandles(c.mint, launch.created_ms, intervalFor(c.at, now), serverCache), c.at);
    if (t) return t;
  }
  if (sol && !launch) {
    const pool = await resolveTopPool("solana", c.mint, serverCache).catch(() => null);
    if (pool) {
      const tf = now - c.at < 9 * 86400 ? MINUTE_15 : HOUR;
      const t = simulate(await getCandles(pool, c.mint, tf, c.at - tf.seconds, now, serverCache, 2, "usd").catch(() => []), c.at);
      if (t) return t;
    }
  }
  if (sol && gmgn.left > 0) {
    gmgn.left--;
    const [, res, step] = GMGN_RES.find(([span]) => now - c.at < span)!;
    const t = simulate(await gmgnKline(c.mint, c.at - step, now, res, serverCache), c.at);
    if (t) return t;
  }
  const m = c.mcap ? await mcapNow(c.mint) : null;
  if (!c.mcap || !m) return null;
  const value = STAKE * (m / c.mcap) * (1 - FEE) ** 2;
  return { value, pnl: value - STAKE, state: "holding", peak: null, now: m / c.mcap };
}

export async function GET(req: Request) {
  const wallet = readSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!wallet) return Response.json({ wallet: null });
  // The corner pill only needs the balance; the history is traded when the panel opens.
  if (new URL(req.url).searchParams.has("lite")) return Response.json({ wallet, credits: await creditsOf(wallet) });
  // The full read pulls up to PRICED candle series upstream (pump.fun, DexScreener).
  if (!allow("me", req, 10, 60)) return tooMany();
  const [credits, checks] = await Promise.all([creditsOf(wallet), checksOf(wallet)]);

  const now = Math.floor(Date.now() / 1000);
  const trades = new Map<string, Trade | null>();
  // GMGN is shared with live coin scans and trips a site-wide breaker on a burst (21 Oct: 4 calls 2.5 s apart did):
  // one call per panel open, the rest fall back to the market cap then vs now.
  const gmgn = { left: 1 };
  const todo = checks.slice(0, PRICED);
  for (let i = 0; i < todo.length; i += 4) {
    const part = todo.slice(i, i + 4);
    const got = await Promise.all(part.map((c) => tradeOf(c, now, gmgn).catch(() => null)));
    part.forEach((c, j) => trades.set(c.mint, got[j]));
  }

  return Response.json({
    wallet,
    credits,
    credit_usd: CREDIT_USD,
    stake: STAKE,
    coins: checks.map((c) => {
      const t = trades.get(c.mint) ?? null;
      return { mint: c.mint, symbol: c.symbol, at: c.at, verdict: c.verdict, pnl: t ? Math.round(t.pnl) : null, state: t?.state ?? null, peak: t?.peak ?? null, now: t?.now ?? null };
    }),
  });
}
