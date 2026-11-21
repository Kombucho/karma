import { BASE58_ADDRESS, EVM_ADDRESS } from "@/lib/karma/data";
import { getStoredScan } from "@/lib/karma/db";
import type { CoinScan } from "@/lib/karma/engine/coin";
import { holdersNow } from "@/lib/karma/holders-now";
import { readLaunchJob } from "@/lib/karma/launch-job";
import { launchStatusFromCheck } from "@/lib/karma/launch-status";
import { READ_GAVE_UP } from "@/lib/karma/read-copy";
import { peekLaunchCheck, type LaunchCheck } from "@/lib/karma/sources/launch-check";
import { serverCache } from "@/lib/karma/registry";
import { allow, tooMany } from "@/lib/karma/throttle";
import { settleVerdict, type Read } from "@/lib/karma/verdict-settle";

/**
 * `GET /api/coin/<mint>/verdicts`: what Karma has already stored for the fast verdict.
 * Launch comes from a finished check or the background job. Holders come from the stored scan.
 * Callers and the dev are read on the page; this request does not start those walks, so they stay
 * `reading` and the snapshot cannot say NO RED FLAGS without them.
 *
 * There is no POST. The old client-written trail is gone: anyone could forge it.
 */
export const dynamic = "force-dynamic";

const valid = (mint: string) => BASE58_ADDRESS.test(mint) || EVM_ADDRESS.test(mint);
const PRIVATE = { headers: { "cache-control": "private, no-store" } };

export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!valid(mint)) return Response.json({ error: "not a coin address" }, { status: 400 });
  if (!allow("verdicts", req, 30, 60)) return tooMany();

  const cached = await peekLaunchCheck(mint, serverCache).catch(() => null);
  const job = cached ? null : await readLaunchJob(mint).catch(() => null);
  let launch: Read<LaunchCheck>;
  if (cached) {
    const http = launchStatusFromCheck(cached);
    launch = http.status === "done" ? { state: "ok", value: cached } : { state: "failed", reason: http.reason || "launch check unavailable" };
  } else if (job?.status === "failed") {
    launch = { state: "failed", reason: job.reason || READ_GAVE_UP };
  } else {
    launch = { state: "deeper" };
  }

  const stored = await getStoredScan<CoinScan>(mint).catch(() => null);
  let holders: Read<{ bad_pct?: number; good_pct?: number; bad?: Array<{ wallet: string; pct: number; tags: string[]; handle: string | null }> }>;
  if (!stored?.scan?.eligible || !stored.scan.holders?.length) {
    holders = { state: "deeper" };
  } else {
    const hn = await holdersNow(mint, stored.scan.holders, stored.scan.checked_at).catch(() => null);
    holders = hn
      ? {
          state: "ok",
          value: {
            bad_pct: hn.bad_pct,
            good_pct: hn.good_pct,
            bad: hn.rows.filter((r) => r.verdict === "bad").map((r) => ({ wallet: r.wallet, pct: r.pct, tags: r.tags, handle: r.handle })),
          },
        }
      : { state: "failed", reason: "couldn't read holders" };
  }

  const feePayer = launch.state === "ok" ? launch.value.creation?.fee_payer ?? null : null;
  const verdict = settleVerdict({
    dev: feePayer ? { state: "deeper" } : { state: "ok", value: "skip" },
    launch,
    callers: { state: "deeper" },
    holders,
  });
  return Response.json(
    {
      level: verdict.level,
      verdict_complete: verdict.verdict_complete,
      missing: verdict.missing,
      inputs: verdict.inputs,
    },
    PRIVATE,
  );
}
