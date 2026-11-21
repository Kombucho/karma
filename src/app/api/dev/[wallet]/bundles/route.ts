import { cookies } from "next/headers";
import { SESSION_COOKIE, isOwnerSession } from "@/lib/karma/access";
import { BASE58_ADDRESS } from "@/lib/karma/data";
import { devBundleHistory } from "@/lib/karma/dev-bundle-history";
import { serverCache } from "@/lib/karma/registry";
import { allow, tooMany } from "@/lib/karma/throttle";

/**
 * POST /api/dev/<wallet>/bundles
 *
 * Last 10 launches and each one's scanned bundle share. Stored scans come back immediately.
 * `?fill=1` scans at most one missing mint, then caches it, for the owner only: a scan costs RPC and this route has no
 * paid gate. The rest stay blank until a coin page scans them — a blank is "not scanned", not 0%.
 */

export async function POST(req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  const { wallet } = await params;
  if (!BASE58_ADDRESS.test(wallet)) return Response.json({ error: "not a Solana address" }, { status: 400 });
  if (!allow("devbundle", req, 4, 6)) return tooMany();
  const owner = isOwnerSession((await cookies()).get(SESSION_COOKIE)?.value);
  const fill = owner && new URL(req.url).searchParams.get("fill") === "1";
  try {
    const history = await devBundleHistory(wallet, serverCache, { maxFresh: fill ? 1 : 0 });
    return Response.json({ ...history, can_fill: owner }, { headers: { "cache-control": "no-store" } });
  } catch (e) {
    return Response.json({ rows: [], note: "Bundle history unavailable right now.", error: (e as Error).message.slice(0, 160) }, { status: 502 });
  }
}
