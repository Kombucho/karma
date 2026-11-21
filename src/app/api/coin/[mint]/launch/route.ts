import { after } from "next/server";
import { BASE58_ADDRESS } from "@/lib/karma/data";
import { readLaunchJob, runLaunchJob, writeLaunchJob } from "@/lib/karma/launch-job";
import { resolveLaunch } from "@/lib/karma/launch-status";
import { logRead } from "@/lib/karma/verdict-settle";
import { launchDex } from "@/lib/karma/sources/creation";
import { peekLaunchCheck, withMemory } from "@/lib/karma/sources/launch-check";
import { serverCache } from "@/lib/karma/registry";
import { allow, tooMany } from "@/lib/karma/throttle";
import { VERDICT_LIMITS_MS } from "@/lib/karma/verdict-limits";

/**
 * `GET /api/coin/<mint>/launch`: creation-block status.
 * A finished read is returned at once. Otherwise the body is `reading` or `failed` and the walk
 * continues after the response. Retrying a finished read does not touch the chain.
 */

export const maxDuration = 60;

export async function GET(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const t0 = Date.now();
  const { mint } = await params;
  if (!BASE58_ADDRESS.test(mint)) return Response.json({ error: "not a Solana mint" }, { status: 400 });
  if (!allow("launch", req, 20, 120)) return tooMany();
  try {
    const cached = await peekLaunchCheck(mint, serverCache);
    const job = cached ? null : await readLaunchJob(mint);
    const dex = !cached && !job && !mint.endsWith("pump") ? await launchDex(mint).catch(() => null) : null;
    const decision = resolveLaunch({
      cached,
      job,
      now: Date.now(),
      limitMs: VERDICT_LIMITS_MS.launch,
      dex,
      mintLooksPump: mint.endsWith("pump"),
    });
    if (decision.job) await writeLaunchJob(mint, decision.job);
    if (decision.start) after(() => runLaunchJob(mint));
    if (decision.http.status === "done" && decision.check) {
      const full = await withMemory(decision.check).catch(() => ({ ...decision.check!, crew: [] }));
      logRead("launch", true, Date.now() - t0, true);
      return Response.json({ status: "done", available: true, ...full }, { headers: { "cache-control": "public, s-maxage=60" } });
    }
    if (decision.http.status !== "reading") logRead("launch", false, Date.now() - t0, !!cached || !!job);
    const store = decision.http.status === "reading" ? "no-store" : "public, s-maxage=60";
    return Response.json(decision.http, { headers: { "cache-control": store } });
  } catch (e) {
    const reason = String((e as Error).message || "launch check unavailable").replace(/https?:\/\/\S+/gi, "the chain").slice(0, 160);
    return Response.json({ status: "failed", available: false, reason }, { status: 502 });
  }
}
