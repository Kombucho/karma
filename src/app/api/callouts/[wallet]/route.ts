import { cookies, headers } from "next/headers";
import { BASE58_ADDRESS, getLatestWalletReport, identityFor } from "@/lib/karma/data";
import { CalloutsUnavailable, UNPRICED_NOTE, needsRescore, scoreCallouts, type Scored } from "@/lib/karma/callouts";
import { putStoredCallerReport } from "@/lib/karma/caller-store";
import type { PumpIdentity } from "@/lib/karma/sources/pump-profile";
import { SESSION_COOKIE, clientIp, isPaying, resolveAccess, takeFresh } from "@/lib/karma/access";
import { withPaidGecko } from "@/lib/karma/sources/geckoterminal";
import { botSubject } from "@/lib/karma/credits";
import { FactCache } from "@/lib/karma/fact-cache";
import { withBudget } from "@/lib/karma/http";
import { allow, tooMany } from "@/lib/karma/throttle";

/**
 * Live callout scoring for any wallet. `POST /api/callouts/<wallet>`
 *
 * The wallet page calls this when the wallet has no report, or a stale one. It reads the wallet's pump.fun
 * callouts, prices each against a true 24h GeckoTerminal window, applies the trust model and stores the
 * result, so every lookup grows the corpus (and the board) instead of being thrown away.
 *
 * Runs in short rounds: each prices what it can in ~50s, stores it, and says whether it's `done`. The page
 * re-renders between rounds, so receipts fill in as they're priced instead of after a 4-minute wait. Settled
 * calls are reused, so a round only spends GeckoTerminal requests (~28/min, the floor) on calls still open.
 */

const ROUND_MS = 50_000;

export async function POST(req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  const { wallet } = await params;
  if (!BASE58_ADDRESS.test(wallet)) return Response.json({ error: "not a Solana address" }, { status: 400 });

  const current = await getLatestWalletReport(wallet);
  if (!needsRescore(current)) return Response.json({ status: "fresh", done: true, computed_at: current!.computed_at });

  // Only scoring is budgeted: answering "already fresh" costs nothing upstream.
  if (!allow("callouts", req, 8, 60)) return tooMany();

  // A wallet nobody has looked at before is a fresh scan under the scan gate (off unless KARMA_GATE=on).
  // Follow-up rounds and refreshes of a known wallet are free: they finish or update work already counted.
  // Crawlers and scripts score new wallets out of their own small allowance, like coin scans.
  const ip = clientIp(await headers());
  const access = current ? null : await resolveAccess((await cookies()).get(SESSION_COOKIE)?.value, ip, null, botSubject(req.headers.get("user-agent") ?? "", ip));
  const ticket = access ? await takeFresh(access) : null;
  if (access && !ticket) {
    return Response.json({ status: "gated", error: `out of free fresh scans today (${access.daily} a day): get credits with $KARMA at karmawtf.app/credits`, used: access.used, daily: access.daily }, { status: 402 });
  }

  try {
    // The paid GeckoTerminal key prices a wallet's first look until every call is read, for everyone: the keyless tier
    // refuses most calls from Vercel's shared IPs, and a 30-call wallet stalled at 22 after 10 minutes (30 Oct 2026).
    // A finished wallet's refreshes stay keyless unless the person pays.
    const unfinished = !current || (current.tokens as Array<{ notes?: string[] }>).some((t) => (t.notes ?? []).includes(UNPRICED_NOTE));
    const paid = unfinished || isPaying(access) || (!access && isPaying(await resolveAccess((await cookies()).get(SESSION_COOKIE)?.value, ip)));
    const lines: string[] = [];
    const t0 = Date.now();
    const { value: report } = await withBudget(ROUND_MS, () => (paid ? withPaidGecko : <T,>(f: () => Promise<T>) => f())(() =>
      scoreCallouts(wallet, {
        handle: current?.handle ?? identityFor(wallet)?.handle ?? null,
        prior: (current?.tokens ?? []) as Scored[],
        priorKind: current?.kind === "apes" ? "apes" : "callouts",
        priorLive: !!(current?.scan as { pump_live?: number } | undefined)?.pump_live,
        priorIdentity: (current?.identity as PumpIdentity | undefined) ?? null,
        cache: new FactCache(),
        partial: true,
        reuseSettled: true,
        log: (l) => lines.push(`${((Date.now() - t0) / 1000).toFixed(1)}s ${l.trim()}`),
      })),
    );
    // One log entry per round: each call's source and time, and why a call failed (Vercel runtime logs).
    console.log(`[callouts ${wallet.slice(0, 6)}] ${paid ? "paid" : "keyless"} gecko, ${((Date.now() - t0) / 1000).toFixed(1)}s\n${lines.join("\n")}`);
    const saved = await putStoredCallerReport(report);
    const unpriced = report.tokens.filter((t) => t.notes.includes(UNPRICED_NOTE)).length;
    return Response.json({
      status: "scored",
      done: unpriced === 0,
      saved,
      callouts: report.tokens.length,
      priced: report.tokens.length - unpriced,
      graded: !!report.trust,
      computed_at: report.computed_at,
    });
  } catch (e) {
    await ticket?.refund();
    // A caller on file whose callout list pump.fun won't serve (403 since 22 Oct 2026): the stored report stands as
    // it is, and the page says nothing rather than "reload".
    if (e instanceof CalloutsUnavailable && current) return Response.json({ status: "fresh", done: true, stale: true, computed_at: current.computed_at });
    // The callout list itself failed (pump.fun rate limit / outage). Never record that as "not a caller".
    return Response.json({ status: "error", error: (e as Error).message }, { status: 502 });
  }
}
