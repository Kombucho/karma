import { cookies } from "next/headers";
import { SESSION_COOKIE, botSubject, clientIp, resolveAccess, takeCoin } from "./access";
import { hasStoredScan } from "./db";

/**
 * The limit on the coin page's side data (/now, /holders, /flow). A coin Karma already read is open to everyone. A coin
 * it hasn't counts as that visitor's fresh scan, once a day, shared with the page. Null when allowed, otherwise the 429
 * to return. Answers `available: false` so the page's panels simply hide.
 */
export async function gateCoinRead(req: Request, mint: string): Promise<Response | null> {
  if (await hasStoredScan(mint)) return null;
  const ip = clientIp(req.headers);
  const access = await resolveAccess((await cookies()).get(SESSION_COOKIE)?.value, ip, botSubject(req.headers.get("user-agent") ?? "", ip));
  if (await takeCoin(access, mint)) return null;
  return Response.json(
    { available: false, error: `today's ${access.daily} free fresh scans are used. coins Karma already read stay open.` },
    { status: 429, headers: { "cache-control": "private, no-store" } },
  );
}
