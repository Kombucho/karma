import { BASE58_ADDRESS } from "@/lib/karma/data";
import { coinBuyers } from "@/lib/karma/coin-buyers";
import { serverCache } from "@/lib/karma/registry";
import { allow, tooMany } from "@/lib/karma/throttle";

/** `GET /api/coin/<mint>/buyers`: the latest people buying the coin (bots left out), with what Karma knows of each. */
export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!BASE58_ADDRESS.test(mint)) return Response.json({ error: "not a Solana mint" }, { status: 400 });
  if (!allow("coin-buyers", req, 20, 60)) return tooMany();
  const r = await coinBuyers(mint, serverCache).catch(() => null);
  if (!r) return Response.json({ error: "the coin's trades couldn't be read right now" }, { status: 502 });
  return Response.json(r, { headers: { "cache-control": "public, s-maxage=30, stale-while-revalidate=60" } });
}
