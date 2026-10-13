import { BASE58_ADDRESS } from "@/lib/karma/data";
import { getLaunchCheck } from "@/lib/karma/sources/launch-check";
import { serverCache, serverRpc } from "@/lib/karma/registry";
import { allow, tooMany } from "@/lib/karma/throttle";

/** `GET /api/coin/<mint>/launch`: the creation-block read (check-skills port). Stored for good once settled. */
export const maxDuration = 60;

export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!BASE58_ADDRESS.test(mint)) return Response.json({ error: "not a Solana mint" }, { status: 400 });
  if (!allow("launch", req, 20, 120)) return tooMany();
  try {
    const r = await getLaunchCheck(serverRpc, mint, serverCache);
    if (!r) return Response.json({ available: false, reason: "launch check covers pump.fun coins for now" });
    return Response.json({ available: true, ...r }, { headers: { "cache-control": "public, s-maxage=60" } });
  } catch (e) {
    return Response.json({ available: false, reason: (e as Error).message.slice(0, 160) }, { status: 502 });
  }
}
