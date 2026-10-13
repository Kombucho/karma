import { BASE58_ADDRESS, getLatestWalletReport, identityFor } from "@/lib/karma/data";
import { needsRescore, scoreCallouts, type Scored } from "@/lib/karma/callouts";
import { putStoredCallerReport } from "@/lib/karma/caller-store";
import { FactCache } from "@/lib/karma/fact-cache";
import { withBudget } from "@/lib/karma/http";
import { allow, tooMany } from "@/lib/karma/throttle";

/**
 * Live callout scoring for any wallet. `POST /api/callouts/<wallet>`
 *
 * The wallet page calls this when the wallet has no report, or a stale one. It reads the wallet's
 * pump.fun callouts, prices each against a true 24h GeckoTerminal window, applies the trust model and
 * stores the result, so every lookup grows the corpus instead of being thrown away.
 *
 * Bounded by a time budget: calls it can't price in time keep their previous result or go in as
 * unsettled, and the next look finishes them. GeckoTerminal's ~30 req/min free tier is the floor here,
 * so a fresh 30-call wallet takes a minute or two; a repeat look inside the freshness window is instant.
 */

export const maxDuration = 300;
const BUDGET_MS = 240_000;

export async function POST(req: Request, { params }: { params: Promise<{ wallet: string }> }) {
  const { wallet } = await params;
  if (!BASE58_ADDRESS.test(wallet)) return Response.json({ error: "not a Solana address" }, { status: 400 });

  const current = await getLatestWalletReport(wallet);
  if (!needsRescore(current)) return Response.json({ status: "fresh", computed_at: current!.computed_at });

  // Only the scoring run is budgeted: answering "already fresh" costs nothing upstream.
  if (!allow("callouts", req, 6, 40)) return tooMany();

  try {
    const { value: report, hit } = await withBudget(BUDGET_MS, () =>
      scoreCallouts(wallet, {
        handle: current?.handle ?? identityFor(wallet)?.handle ?? null,
        prior: (current?.tokens ?? []) as Scored[],
        cache: new FactCache(),
        partial: true,
        reuseSettled: true,
      }),
    );
    const saved = await putStoredCallerReport(report);
    return Response.json({
      status: "scored",
      partial: hit,
      saved,
      callouts: report.scan.callouts,
      graded: !!report.trust,
      computed_at: report.computed_at,
    });
  } catch (e) {
    // The callout list itself failed (pump.fun rate limit / outage). Never record that as "not a caller".
    return Response.json({ status: "error", error: (e as Error).message }, { status: 502 });
  }
}
