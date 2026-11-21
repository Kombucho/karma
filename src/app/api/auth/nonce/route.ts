import { issueNonce } from "@/lib/karma/access";
import { allow, tooMany } from "@/lib/karma/throttle";

/** A one-time nonce for the sign-in message: a captured signature can't be replayed. */
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!allow("auth-nonce", req, 10, 120)) return tooMany();
  return Response.json({ nonce: issueNonce() }, { headers: { "cache-control": "private, no-store" } });
}
