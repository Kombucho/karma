import { BASE58_ADDRESS } from "@/lib/karma/data";
import { gateCoinRead } from "@/lib/karma/read-gate";
import { recentFlow } from "@/lib/karma/sources/recent-flow";
import { serverCache, serverRpc } from "@/lib/karma/registry";
import { platformLabel, trackPlatforms } from "@/lib/karma/platform-memory";
import { terminalOf } from "@/lib/karma/sources/terminals";
import { allow, tooMany } from "@/lib/karma/throttle";

/**
 * `GET /api/coin/<mint>/flow?w=<wallet>,<wallet>…`: what the given top holders bought and sold in the last 24h
 * (pump.fun's per-coin trade feed). Loaded after the page renders: a cold read pages the feed for ~10-20s.
 */

export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!BASE58_ADDRESS.test(mint)) return Response.json({ error: "not a Solana mint" }, { status: 400 });
  if (!allow("flow", req, 10, 60)) return tooMany();
  const gated = await gateCoinRead(req, mint);
  if (gated) return gated;
  const wallets = (new URL(req.url).searchParams.get("w") ?? "").split(",").filter((w) => BASE58_ADDRESS.test(w)).slice(0, 25);
  if (!wallets.length) return Response.json({ error: "no wallets" }, { status: 400 });
  const f = await recentFlow(mint, wallets, { maxPages: 10, cache: serverCache }).catch(() => null);
  if (!f) return Response.json({ available: false });
  // What each seller sold through (one cached tx read each), kept in platform memory too.
  const sellers = [...f.wallets.values()].filter((w) => w.last_sell_sig).slice(0, 8);
  const via = new Map<string, string>();
  await Promise.all(
    sellers.map(async (w) => {
      const p = await terminalOf(serverRpc, w.last_sell_sig!, serverCache, w.wallet).catch(() => null);
      if (p) via.set(w.wallet, platformLabel(p.id, p.name));
    }),
  );
  await trackPlatforms(serverRpc, serverCache, sellers.map((w) => ({ wallet: w.wallet, sig: w.last_sell_sig, at: w.last_sell_at ?? 0, context: "sell" as const }))).catch(() => 0);
  return Response.json(
    { available: true, window_s: f.window_s, from: f.from, to: f.to, complete: f.complete, trades_read: f.trades_read, wallets: [...f.wallets.values()].map((w) => ({ ...w, via: via.get(w.wallet) ?? null })) },
    { headers: { "cache-control": "public, s-maxage=300" } },
  );
}
