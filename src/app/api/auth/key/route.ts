import { cookies } from "next/headers";
import { SESSION_COOKIE, SESSION_DAYS, signSession } from "@/lib/karma/access";
import { walletForKey } from "@/lib/karma/credits";
import { allow, tooMany } from "@/lib/karma/throttle";

/**
 * An API key, turned into a browser session: for agents that load Karma's pages (screenshots of a coin page) and not
 * only the API. GET /api/auth/key?k=<key>&next=/coin/<mint> sets the same signed session cookie a wallet sign-in sets,
 * for the key's wallet, and redirects. The key itself never goes into the cookie.
 */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!allow("key-session", req, 10, 60)) return tooMany();
  const url = new URL(req.url);
  const wallet = await walletForKey(url.searchParams.get("k"));
  if (!wallet) return Response.json({ error: "unknown API key" }, { status: 401 });
  (await cookies()).set(SESSION_COOKIE, signSession(wallet), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
  // Only same-site paths: never an open redirect.
  const next = url.searchParams.get("next") ?? "/";
  return Response.redirect(new URL(next.startsWith("/") && !next.startsWith("//") ? next : "/", url.origin), 302);
}
