import { BASE58_ADDRESS, EVM_ADDRESS } from "@/lib/karma/data";
import { coinCallers } from "@/lib/karma/coin-callers";
import { serverCache } from "@/lib/karma/registry";
import { allow, tooMany } from "@/lib/karma/throttle";

/** `GET /api/coin/<mint>/callers`: every pump.fun caller of the coin, earliest first, with their Karma. */
export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!BASE58_ADDRESS.test(mint) && !EVM_ADDRESS.test(mint)) return Response.json({ error: "not a coin address" }, { status: 400 });
  // Each new coin spends a call on the pump.fun key, whose terms bar bulk crawls.
  if (!allow("callers", req, 10, 30)) return tooMany();
  const r = await coinCallers(mint, serverCache);
  if (!r) return Response.json({ error: "pump.fun callouts unavailable right now" }, { status: 502 });
  return Response.json(r, { headers: { "cache-control": "public, s-maxage=60, stale-while-revalidate=120" } });
}
