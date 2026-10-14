import { BASE58_ADDRESS } from "@/lib/karma/data";
import { recentFlow } from "@/lib/karma/sources/recent-flow";
import { serverCache } from "@/lib/karma/registry";
import { allow, tooMany } from "@/lib/karma/throttle";

/**
 * `GET /api/coin/<mint>/flow?w=<wallet>,<wallet>…`: what the given top holders bought and sold in the last 24h
 * (pump.fun's per-coin trade feed). Loaded after the page renders: a cold read pages the feed for ~10-20s.
 */
export const maxDuration = 60;

export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!BASE58_ADDRESS.test(mint)) return Response.json({ error: "not a Solana mint" }, { status: 400 });
  if (!allow("flow", req, 10, 60)) return tooMany();
  const wallets = (new URL(req.url).searchParams.get("w") ?? "").split(",").filter((w) => BASE58_ADDRESS.test(w)).slice(0, 25);
  if (!wallets.length) return Response.json({ error: "no wallets" }, { status: 400 });
  const f = await recentFlow(mint, wallets, { maxPages: 10, cache: serverCache }).catch(() => null);
  if (!f) return Response.json({ available: false });
  return Response.json(
    { available: true, window_s: f.window_s, from: f.from, to: f.to, complete: f.complete, trades_read: f.trades_read, wallets: [...f.wallets.values()] },
    { headers: { "cache-control": "public, s-maxage=300" } },
  );
}
