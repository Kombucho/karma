import { cookies, headers } from "next/headers";
import { BASE58_ADDRESS } from "@/lib/karma/data";
import {
  SESSION_COOKIE, SESSION_DAYS, clientIp, resolveAccess, signInMessage, signSession, spendNonce, verifyWalletSignature,
} from "@/lib/karma/access";
import { takeWelcome } from "@/lib/karma/welcome";

/**
 * Wallet sign-in for hold-to-scan. The client asks its wallet to sign signInMessage() (no
 * transaction, no fees), posts it here, and gets an HMAC'd session cookie naming the wallet.
 *
 *   GET    → the caller's current access (tier, used/daily), for the paywall UI
 *   POST   → { wallet, issuedAt, nonce (from /api/auth/nonce), signature (base64) } → sets the cookie, plus a one-time `welcome` note if one waits
 *   DELETE → signs out
 */
export const dynamic = "force-dynamic";

const MAX_SKEW_MS = 10 * 60_000;

function view(a: Awaited<ReturnType<typeof resolveAccess>>) {
  return {
    wallet: a.wallet,
    tier: a.tier,
    daily: Number.isFinite(a.daily) ? a.daily : null,
    used: a.used,
    credits: a.credits,
  };
}

export async function GET() {
  const [c, h] = await Promise.all([cookies(), headers()]);
  return Response.json(view(await resolveAccess(c.get(SESSION_COOKIE)?.value, clientIp(h))));
}

export async function POST(req: Request) {
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return Response.json({ error: "bad request" }, { status: 415 });
  const body = (await req.json().catch(() => null)) as { wallet?: string; issuedAt?: string; nonce?: string; signature?: string } | null;
  const { wallet, issuedAt, nonce, signature } = body ?? {};
  if (!wallet || !BASE58_ADDRESS.test(wallet) || !issuedAt || !nonce || !signature) return Response.json({ error: "bad request" }, { status: 400 });

  const t = Date.parse(issuedAt);
  if (!Number.isFinite(t) || Math.abs(Date.now() - t) > MAX_SKEW_MS) return Response.json({ error: "signature expired, try again" }, { status: 400 });

  const h = await headers();
  const host = h.get("host") ?? new URL(req.url).host;
  if (!verifyWalletSignature(wallet, signInMessage(wallet, host, issuedAt, nonce), signature))
    return Response.json({ error: "signature doesn't match this wallet" }, { status: 401 });
  if (!(await spendNonce(nonce))) return Response.json({ error: "signature expired, try again" }, { status: 400 });

  const token = signSession(wallet);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_DAYS * 86400,
  });
  const [access, welcome] = await Promise.all([resolveAccess(token, clientIp(h)), takeWelcome(wallet)]);
  return Response.json({ ...view(access), welcome });
}

export async function DELETE() {
  (await cookies()).delete(SESSION_COOKIE);
  return Response.json({ ok: true });
}
