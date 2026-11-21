import { BASE58_ADDRESS } from "@/lib/karma/data";
import { coinBuyers } from "@/lib/karma/coin-buyers";
import { READ_GAVE_UP } from "@/lib/karma/read-copy";
import { logRead } from "@/lib/karma/verdict-settle";
import { serverCache } from "@/lib/karma/registry";
import { allow, tooMany } from "@/lib/karma/throttle";
import { VERDICT_HARD_CAP_MS } from "@/lib/karma/verdict-limits";

/** `GET /api/coin/<mint>/buyers`: the latest people buying the coin (bots left out), with what Karma knows of each.
 *  The request stays open until the read lands or the hard cap. The page settles its word sooner and keeps this fetch. */
export const maxDuration = 180;

export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!BASE58_ADDRESS.test(mint)) return Response.json({ error: "not a Solana mint" }, { status: 400 });
  if (!allow("coin-buyers", req, 20, 60)) return tooMany();
  const t0 = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), VERDICT_HARD_CAP_MS);
  });
  const raced = await Promise.race([coinBuyers(mint, serverCache).then((v) => ({ v })), timeout]);
  if (timer) clearTimeout(timer);
  if (raced === "timeout") {
    logRead("callers", false, Date.now() - t0);
    return Response.json({ status: "failed", available: false, reason: READ_GAVE_UP });
  }
  if (!raced.v) {
    logRead("callers", false, Date.now() - t0);
    return Response.json({ status: "failed", available: false, reason: "the coin's trades couldn't be read right now" });
  }
  logRead("callers", true, Date.now() - t0);
  return Response.json(raced.v, { headers: { "cache-control": "public, s-maxage=30, stale-while-revalidate=60" } });
}
