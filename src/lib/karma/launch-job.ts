import { db } from "./db";
import { logRead } from "./verdict-settle";
import { LAUNCH_ELSEWHERE, LAUNCH_TOO_FAR, NOT_IN_TIME } from "./read-copy";
import { launchStatusFromCheck, type LaunchJob } from "./launch-status";
import { getLaunchCheck } from "./sources/launch-check";
import { serverCache, serverRpc } from "./registry";
import { VERDICT_LIMITS_MS } from "./verdict-limits";

/**
 * Durable launch-read status. Memory covers this process; wallet_facts covers the next instance.
 * A failed "elsewhere" or "too far back" row is kept. A timeout can be tried again after ten minutes.
 */

const KEY = (mint: string) => `launchjob:${mint}`;
const FAIL_TTL_MS = 10 * 60_000;

const g = globalThis as typeof globalThis & { __karmaLaunchJobs?: Map<string, LaunchJob> };
function mem(): Map<string, LaunchJob> {
  return (g.__karmaLaunchJobs ??= new Map());
}

export async function readLaunchJob(mint: string): Promise<LaunchJob | null> {
  const hit = mem().get(mint);
  if (hit) return hit;
  const c = db();
  if (!c) return null;
  const { data } = await c.from("wallet_facts").select("v, exp").eq("key", KEY(mint)).maybeSingle().then((r) => r, () => ({ data: null }));
  if (!data?.v) return null;
  const exp = (data as { exp?: string | null }).exp;
  if (exp && new Date(exp).getTime() < Date.now()) return null;
  const job = data.v as LaunchJob;
  mem().set(mint, job);
  return job;
}

export async function writeLaunchJob(mint: string, job: LaunchJob): Promise<void> {
  mem().set(mint, job);
  const c = db();
  if (!c) return;
  const exp = job.durable || job.status === "done" ? null : new Date(Date.now() + (job.status === "failed" ? FAIL_TTL_MS : VERDICT_LIMITS_MS.launch + 15_000)).toISOString();
  await c
    .from("wallet_facts")
    .upsert({ key: KEY(mint), v: job, exp, updated_at: new Date().toISOString() }, { onConflict: "key" })
    .then(() => undefined, () => undefined);
}

function publicReason(msg: string): string {
  const clean = msg.replace(/https?:\/\/\S+/gi, "the chain").replace(/api-key=\S+/gi, "").slice(0, 160).trim();
  if (/timeout|aborted|timed out/i.test(clean)) return NOT_IN_TIME;
  if (/cleaned up|long-term storage|first available block|not available/i.test(clean)) return LAUNCH_TOO_FAR;
  return clean || "launch check unavailable";
}

/** The chain walk. The route has already told the caller `reading`. */
export async function runLaunchJob(mint: string): Promise<void> {
  const t0 = Date.now();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), VERDICT_LIMITS_MS.launch);
  });
  try {
    const raced = await Promise.race([getLaunchCheck(serverRpc, mint, serverCache).then((check) => ({ check })), timeout]);
    if (timer) clearTimeout(timer);
    if (raced === "timeout") {
      await writeLaunchJob(mint, { status: "failed", reason: NOT_IN_TIME, started_at: t0 });
      logRead("launch", false, Date.now() - t0, false);
      return;
    }
    const check = raced.check;
    if (!check) {
      await writeLaunchJob(mint, { status: "failed", reason: "couldn't place this coin's launch: no pump.fun record and no pool on record", started_at: t0, durable: true });
      logRead("launch", false, Date.now() - t0, false);
      return;
    }
    const http = launchStatusFromCheck(check);
    if (http.status === "failed") {
      const durable = http.reason === LAUNCH_ELSEWHERE || http.reason === LAUNCH_TOO_FAR;
      await writeLaunchJob(mint, { status: "failed", reason: http.reason, started_at: t0, durable });
      logRead("launch", false, Date.now() - t0, false);
      return;
    }
    await writeLaunchJob(mint, { status: "done", started_at: t0, durable: true });
    logRead("launch", true, Date.now() - t0, false);
  } catch (e) {
    if (timer) clearTimeout(timer);
    await writeLaunchJob(mint, { status: "failed", reason: publicReason((e as Error).message || ""), started_at: t0 });
    logRead("launch", false, Date.now() - t0, false);
  }
}
