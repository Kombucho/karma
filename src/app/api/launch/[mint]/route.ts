import { getTokenMeta } from "@/lib/karma/sources/dexscreener";
import { getCandles } from "@/lib/karma/sources/geckoterminal";
import { serverCache } from "@/lib/karma/registry";
import { allow, tooMany } from "@/lib/karma/throttle";

/**
 * `GET /api/launch/<mint>?t=<launch unix s>`: a launch's first day as 5-minute closes, for the dev page's pop-up
 * chart. Every pool the token trades in (the pump.fun curve, then PumpSwap after migration) is read and merged, so
 * the line runs through migration. Prices are a multiple of the first close. Cached: a day that's over never changes.
 */
const MINUTE_5 = { timeframe: "minute" as const, aggregate: 5, seconds: 300 };
const MINT = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const DAY = 86400;

export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  const t = Number(new URL(req.url).searchParams.get("t"));
  if (!MINT.test(mint) || !Number.isFinite(t) || t <= 0) return Response.json({ error: "bad launch ref" }, { status: 400 });
  if (!allow("launch", req, 20, 60)) return tooMany();

  const now = Math.floor(Date.now() / 1000);
  const to = Math.min(now, t + DAY);
  const meta = await getTokenMeta(mint, serverCache).catch(() => null);
  const pools = (meta?.pools ?? []).slice(0, 3);
  const byT = new Map<number, number>();
  let high = 0;
  for (const p of pools) {
    const cs = await getCandles(p.address, mint, MINUTE_5, t - 300, to, serverCache, 1).catch(() => []);
    for (const c of cs) {
      if (!byT.has(c.t)) byT.set(c.t, c.c);
      high = Math.max(high, c.h);
    }
  }
  const series = [...byT].sort((a, b) => a[0] - b[0]);
  if (series.length < 2) return Response.json({ points: [], reason: pools.length ? "no trades in its first day" : "no trading pool found" });
  const base = series[0][1];
  const points = series.map(([at, c]) => [at - t, Math.round((c / base) * 1e4) / 1e4]);
  const done = to < now;
  return Response.json(
    // Peak from candle highs: a launch spike usually lives inside the first candle, which a close would miss.
    { points, from: t, to, peak: Math.round((Math.max(high, ...series.map((x) => x[1])) / base) * 100) / 100, end: points[points.length - 1][1] },
    { headers: { "cache-control": done ? "public, s-maxage=86400, immutable" : "public, s-maxage=300" } },
  );
}
