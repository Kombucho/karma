import { cookies } from "next/headers";
import { SESSION_COOKIE, readSession, sessionViaKey } from "@/lib/karma/access";
import { CREDIT_USD, PromoError, TREASURY, claimPayments, claimPromo, creditsOf, issueApiKey, karmaPriceUsd, listApiKeys, revokeApiKey } from "@/lib/karma/credits";
import { allow, tooMany } from "@/lib/karma/throttle";

/**
 * Credits for the signed-in wallet.
 *   GET                         → balance, price, treasury
 *   POST { action: "claim" }    → credit this wallet's unclaimed $KARMA transfers to the treasury
 *   POST { action: "key" }      → a new API key spending this wallet's credits (shown once)
 *   POST { action: "keys" }     → this wallet's keys, by id
 *   POST { action: "revoke", id } → deletes one of them
 *   POST { action: "promo", code } → a promo code's free credits, once per wallet, while spots last
 */
export const dynamic = "force-dynamic";

async function signedIn(): Promise<string | null> {
  return readSession((await cookies()).get(SESSION_COOKIE)?.value);
}

export async function GET() {
  const wallet = await signedIn();
  const price = await karmaPriceUsd();
  return Response.json({
    wallet,
    credits: wallet ? await creditsOf(wallet) : 0,
    credit_usd: CREDIT_USD,
    karma_usd: price,
    karma_per_credit: price ? CREDIT_USD / price : null,
    treasury: TREASURY || null,
  });
}

export async function POST(req: Request) {
  const wallet = await signedIn();
  if (!wallet) return Response.json({ error: "sign in with your wallet first" }, { status: 401 });
  if (!allow("credits", req, 6, 60)) return tooMany();
  const body = (await req.json().catch(() => ({}))) as { action?: string; code?: string; id?: string };
  try {
    if (body.action === "claim") return Response.json(await claimPayments(wallet));
    if (body.action === "promo") return Response.json(await claimPromo(wallet, String(body.code ?? "")));
    if (["key", "keys", "revoke"].includes(body.action ?? "") && sessionViaKey((await cookies()).get(SESSION_COOKIE)?.value))
      return Response.json({ error: "sign in with your wallet to manage keys" }, { status: 403 });
    if (body.action === "keys") return Response.json({ keys: await listApiKeys(wallet) });
    if (body.action === "revoke") {
      if (!(await revokeApiKey(wallet, String(body.id ?? "")))) return Response.json({ error: "no such key on this wallet" }, { status: 404 });
      return Response.json({ keys: await listApiKeys(wallet) });
    }
    if (body.action === "key") {
      if ((await creditsOf(wallet)) <= 0) return Response.json({ error: "get credits first: a key spends them" }, { status: 402 });
      return Response.json({ key: await issueApiKey(wallet) });
    }
    return Response.json({ error: "unknown action" }, { status: 400 });
  } catch (e) {
    if (e instanceof PromoError) return Response.json({ error: e.message }, { status: 400 });
    return Response.json({ error: (e as Error).message }, { status: 502 });
  }
}
