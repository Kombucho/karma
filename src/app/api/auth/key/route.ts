import { cookies } from "next/headers";
import { KEY_SESSION_SECONDS, SESSION_COOKIE, signSession } from "@/lib/karma/access";
import { keyFrom, walletForKey } from "@/lib/karma/credits";
import { allow, tooMany } from "@/lib/karma/throttle";

/**
 * An API key, turned into a browser session: for agents that load Karma's pages (screenshots of a coin page) and not
 * only the API. POST with `Authorization: Bearer <key>` sets a one-hour session cookie for the key's wallet. The key
 * travels in a header, never a URL, and a link can't sign anyone in. That session can't make or revoke keys.
 */
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  if (!allow("key-session", req, 10, 60)) return tooMany();
  const wallet = await walletForKey(keyFrom(req.headers));
  if (!wallet) return Response.json({ error: "unknown API key" }, { status: 401 });
  (await cookies()).set(SESSION_COOKIE, signSession(wallet, true), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: KEY_SESSION_SECONDS,
  });
  return Response.json({ ok: true, expires_in: KEY_SESSION_SECONDS }, { headers: { "cache-control": "private, no-store" } });
}
