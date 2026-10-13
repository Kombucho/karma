import { BASE58_ADDRESS } from "@/lib/karma/data";
import { devReport } from "@/lib/karma/dev-karma";
import { serverCache, serverRpc } from "@/lib/karma/registry";
import { allow, tooMany } from "@/lib/karma/throttle";

/**
 * `POST /api/dev/<wallet>`: Dev Karma, how this wallet's pump.fun launches treated their buyers.
 * Stored (fresh 6h), including "not a dev", so every wallet page can ask cheaply.
 */
export const maxDuration = 120;

export async function POST(req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  const { wallet } = await params;
  if (!BASE58_ADDRESS.test(wallet)) return Response.json({ error: "not a Solana address" }, { status: 400 });
  if (!allow("dev", req, 20, 120)) return tooMany();
  try {
    const r = await devReport(serverRpc, wallet, serverCache);
    return Response.json(r ? { is_dev: true, ...r } : { is_dev: false });
  } catch (e) {
    return Response.json({ is_dev: null, error: (e as Error).message.slice(0, 160) }, { status: 502 });
  }
}
