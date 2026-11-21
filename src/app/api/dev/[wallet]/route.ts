import { BASE58_ADDRESS } from "@/lib/karma/data";
import { devReport } from "@/lib/karma/dev-karma";
import { READ_GAVE_UP } from "@/lib/karma/read-copy";
import { logRead } from "@/lib/karma/verdict-settle";
import { serverCache, serverRpc } from "@/lib/karma/registry";
import { allow, tooMany } from "@/lib/karma/throttle";
import { VERDICT_HARD_CAP_MS } from "@/lib/karma/verdict-limits";

/**
 * `POST /api/dev/<wallet>`: Dev Karma, how this wallet's pump.fun launches treated their buyers.
 * Stored (fresh 6h), including "not a dev", so every wallet page can ask cheaply.
 * The request stays open until the read lands or the hard cap. The page settles its word sooner.
 */
export const maxDuration = 180;

export async function POST(req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  const { wallet } = await params;
  if (!BASE58_ADDRESS.test(wallet)) return Response.json({ error: "not a Solana address" }, { status: 400 });
  if (!allow("dev", req, 20, 120)) return tooMany();
  const t0 = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), VERDICT_HARD_CAP_MS);
  });
  try {
    const raced = await Promise.race([devReport(serverRpc, wallet, serverCache).then((r) => ({ r })), timeout]);
    if (timer) clearTimeout(timer);
    if (raced === "timeout") {
      logRead("dev", false, Date.now() - t0);
      return Response.json({ status: "failed", available: false, is_dev: null, reason: READ_GAVE_UP });
    }
    logRead("dev", true, Date.now() - t0);
    return Response.json(raced.r ? { is_dev: true, ...raced.r } : { is_dev: false });
  } catch (e) {
    if (timer) clearTimeout(timer);
    logRead("dev", false, Date.now() - t0);
    const reason = String((e as Error).message || "couldn't read the dev's record").replace(/https?:\/\/\S+/gi, "the chain").slice(0, 160);
    return Response.json({ status: "failed", available: false, is_dev: null, reason }, { status: 502 });
  }
}
