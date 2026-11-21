import type { LaunchCheck } from "./sources/launch-check";
import { LAUNCH_ELSEWHERE, LAUNCH_TOO_FAR, LAUNCH_UNREADABLE, READ_GAVE_UP } from "./read-copy";
import { LAUNCH_CHEAP_MAX_AGE_S } from "./verdict-limits";

/**
 * Launch-read status. A finished check is returned immediately. Anything else is a durable
 * reading / failed row, and the chain walk runs after the response.
 */

export type LaunchPhase = "reading" | "done" | "failed";

export interface LaunchHttp {
  status: LaunchPhase;
  available: boolean;
  reason?: string;
}

export interface LaunchJob {
  status: "reading" | "failed" | "done";
  reason?: string;
  started_at: number;
  /** Unsupported launchpad and too-old results stay, so the next request does not walk the chain again. */
  durable?: boolean;
}

export interface LaunchDecision {
  http: LaunchHttp;
  check?: LaunchCheck;
  /** The route should start the chain walk after it has stored `job`. */
  start?: boolean;
  job?: LaunchJob;
}

/** pump.fun (including its pool) and Raydium LaunchLab are the reads Karma will spend a block walk on. */
export function launchpadFromDex(dex: string | null | undefined): "supported" | "elsewhere" | "unknown" {
  if (!dex) return "unknown";
  const d = dex.toLowerCase();
  if (d.includes("pump") || d.includes("launchlab")) return "supported";
  if (/^[a-z0-9-]+$/.test(d)) return "elsewhere";
  return "unknown";
}

export function launchStatusFromCheck(check: LaunchCheck, now = Math.floor(Date.now() / 1000)): LaunchHttp {
  const notes = check.not_evaluated ?? [];
  if (notes.some((s) => s === LAUNCH_TOO_FAR || /too far back/i.test(s))) return { status: "failed", available: false, reason: LAUNCH_TOO_FAR };
  if (notes.includes(LAUNCH_UNREADABLE) || notes.includes("the creation block could not be read")) {
    const age = check.creation ? now - check.creation.block_time : null;
    if (age != null && age > LAUNCH_CHEAP_MAX_AGE_S) return { status: "failed", available: false, reason: LAUNCH_TOO_FAR };
    return { status: "failed", available: false, reason: LAUNCH_UNREADABLE };
  }
  if (!check.creation && check.launchpad && launchpadFromDex(check.launchpad) === "elsewhere") {
    return { status: "failed", available: false, reason: LAUNCH_ELSEWHERE };
  }
  return { status: "done", available: true };
}

/**
 * Decide the HTTP body without touching the chain. A cached finished check does not call for a run.
 * An unsupported dex fails in place. Otherwise the caller starts one background read.
 */
export function resolveLaunch(opts: {
  cached: LaunchCheck | null;
  job: LaunchJob | null;
  now: number;
  limitMs: number;
  dex?: string | null;
  mintLooksPump?: boolean;
}): LaunchDecision {
  if (opts.cached) {
    const http = launchStatusFromCheck(opts.cached, Math.floor(opts.now / 1000));
    return { http, check: http.status === "done" ? opts.cached : undefined };
  }
  const job = opts.job;
  if (job?.status === "reading" && opts.now - job.started_at < opts.limitMs) {
    return { http: { status: "reading", available: false, reason: "reading the launch" } };
  }
  if (job?.status === "reading") {
    const failed: LaunchJob = { status: "failed", reason: READ_GAVE_UP, started_at: job.started_at };
    return { http: { status: "failed", available: false, reason: READ_GAVE_UP }, job: failed };
  }
  if (job?.status === "failed") {
    return { http: { status: "failed", available: false, reason: job.reason || "launch check unavailable" } };
  }
  if (job?.status === "done") {
    // The check row should have answered above. If it is gone, do not pretend the read succeeded.
    return { http: { status: "failed", available: false, reason: "launch check unavailable" } };
  }
  if (!opts.mintLooksPump && launchpadFromDex(opts.dex) === "elsewhere") {
    const failed: LaunchJob = { status: "failed", reason: LAUNCH_ELSEWHERE, started_at: opts.now, durable: true };
    return { http: { status: "failed", available: false, reason: LAUNCH_ELSEWHERE }, job: failed };
  }
  const reading: LaunchJob = { status: "reading", started_at: opts.now };
  return { http: { status: "reading", available: false, reason: "reading the launch" }, start: true, job: reading };
}
