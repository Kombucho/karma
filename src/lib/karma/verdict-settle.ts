import { buyerRecordCopy, NOT_IN_TIME, overlapCopy, quietLaunchCopy } from "./read-copy";
import { VERDICT_INPUTS, type VerdictInput } from "./verdict-limits";

/**
 * The fast verdict at the top of a coin page. Each input is pending, a successful read, or a failed
 * payload. A timeout must be a failed payload (`available: false` and a reason). Leaving the input
 * null and clearing "pending" used to fall through to NO RED FLAGS.
 */

export type Level = "danger" | "careful" | "ok";
export type VerdictLevel = Level | "reading" | "unknown" | "partial";
export type FlagMark = "✓" | "✗" | "·";

export const VERDICT_WORD: Record<VerdictLevel, string> = {
  danger: "DANGER",
  careful: "CAREFUL",
  ok: "NO RED FLAGS",
  reading: "READING",
  unknown: "NO RECORD",
  partial: "PARTLY READ",
};

export interface FailedPayload {
  available: false;
  reason: string;
  timed_out?: boolean;
}

/** What a deadline writes when the read has not arrived. Null while the budget is still open. */
export function deadlinePayload(elapsedMs: number, limitMs: number, reason = NOT_IN_TIME): FailedPayload | null {
  if (elapsedMs < limitMs) return null;
  return { available: false, reason, timed_out: true };
}

export type Read<T> = { state: "pending" } | { state: "ok"; value: T } | { state: "failed"; reason: string; timed_out?: boolean };

export interface DevFacts {
  is_dev: boolean | null;
  launches?: number;
  trust?: { grade: string; verdict: string } | null;
  standing?: { kind: string; text: string } | null;
}

export interface LaunchFacts {
  creation?: { block_time: number } | null;
  score?: { points: number; rows: { label: string; fired: boolean }[] };
  others_pct?: number;
  slot_buyers?: { is_dev: boolean; pct: number; exited_in_s: number | null }[];
  crew?: Array<{ mint: string; shared: string[] }>;
}

export interface BuyerFacts {
  verdict: "bad" | "good" | "unknown";
}

export interface HolderFacts {
  bad_pct?: number;
  good_pct?: number;
  bad?: Array<{ wallet: string; pct: number; tags: string[]; handle: string | null }>;
}

export interface VerdictFlag {
  level: Level;
  text: string;
  mark: FlagMark;
}

export interface SettledVerdict {
  level: VerdictLevel;
  flags: VerdictFlag[];
  pending: boolean;
  verdict_complete: boolean;
  missing: VerdictInput[];
  /** Inputs that missed their deadline. The page prints `not read in time: …` from this list. */
  not_in_time: VerdictInput[];
}

const DAY_S = 86_400;

/** Insider and creation-block lines never get a check mark, including an at-launch flag dropped to ok on an old coin. */
const INSIDER_OR_CREATION = /insider|creation block|at launch|the instant it launched|first buy|block-0|bought at launch/i;

export function flagMark(level: Level, text: string): FlagMark {
  if (level !== "ok") return "✗";
  if (INSIDER_OR_CREATION.test(text)) return "·";
  return "✓";
}

function late(read: Read<unknown>): boolean {
  return read.state === "failed" && (read.timed_out === true || read.reason === NOT_IN_TIME);
}

export function settleVerdict(input: {
  dev: Read<DevFacts | "skip">;
  launch: Read<LaunchFacts>;
  callers: Read<BuyerFacts[]>;
  holders: Read<HolderFacts>;
}): SettledVerdict {
  const reads: Record<VerdictInput, Read<unknown>> = input;
  const flags: VerdictFlag[] = [];
  const push = (level: Level, text: string) => flags.push({ level, text, mark: flagMark(level, text) });

  const dev = input.dev.state === "ok" && input.dev.value !== "skip" ? input.dev.value : null;
  const launch = input.launch.state === "ok" ? input.launch.value : null;
  const list = input.callers.state === "ok" ? input.callers.value : [];
  const holders = input.holders.state === "ok" ? input.holders.value : null;

  const launchedAt = launch?.creation?.block_time ?? null;
  const old = launchedAt !== null && Date.now() / 1000 - launchedAt > DAY_S;
  const t = dev?.is_dev ? dev.trust : null;
  const why = (v: string) => v.replace(/\.$/, "").replace(/^./, (c) => c.toLowerCase());
  if (t?.grade === "F") push("danger", `the dev who launched it has a bad record (graded F): ${why(t.verdict)}`);
  else if (t?.grade === "D") push("careful", `the dev who launched it has a weak record (graded D): ${why(t.verdict)}`);
  else if (t) push("ok", `the dev has a ${t.grade} record over ${dev!.launches} launch${dev!.launches === 1 ? "" : "es"}`);
  else if (dev?.is_dev && dev.standing?.kind === "factory") push("careful", `the dev is a launch factory: ${why(dev.standing.text.replace(/^Launch factory: /, "").replace(/\. Not graded.*$/, ""))}`);

  const sc = launch?.score;
  const insiders = launch?.others_pct ?? 0;
  const atLaunch = old ? "at launch, " : "";
  if (sc && sc.points >= 50 && insiders >= 20) push(old ? "careful" : "danger", `${atLaunch}other wallets grabbed ${insiders.toFixed(0)}% of the coin the instant it launched, alongside the dev`);
  else if (sc && sc.points >= 25) {
    const fired = sc.rows.find((r) => r.fired)?.label.toLowerCase();
    const detail = insiders >= 1 ? `${insiders.toFixed(0)}% to other wallets` : fired;
    push(old ? "ok" : "careful", `${atLaunch}the launch shows signs of insiders buying with the dev${detail ? ` (${detail})` : ""}`);
  } else if (sc) push("ok", quietLaunchCopy());

  const devOut = launch?.slot_buyers?.find((b) => b.is_dev && b.exited_in_s !== null);
  if (devOut && devOut.pct >= 1 && !old) push("careful", `the dev sold their whole ${devOut.pct.toFixed(1)}% first buy within ${devOut.exited_in_s}s of launch`);

  if (holders && holders.bad_pct !== undefined) {
    const worst = (holders.bad ?? []).slice().sort((a, b) => b.pct - a.pct)[0];
    const who = worst ? ` (biggest: ${worst.handle ? `@${worst.handle}` : `${worst.wallet.slice(0, 4)}…`} ${worst.pct.toFixed(1)}%, ${worst.tags[0]})` : "";
    if (holders.bad_pct >= 20) push("danger", `${holders.bad_pct.toFixed(0)}% of the coin is held by wallets with a bad record, who could dump on you${who}`);
    else if (holders.bad_pct >= 8) push("careful", `${holders.bad_pct.toFixed(0)}% of the coin is held by wallets with a bad record${who}`);
    else if ((holders.good_pct ?? 0) >= 10) push("ok", `${(holders.good_pct ?? 0).toFixed(0)}% of the coin is held by wallets with a good record, ${holders.bad_pct.toFixed(0)}% by bad ones`);
  }

  const crew = [...(launch?.crew ?? [])].sort((a, b) => b.shared.length - a.shared.length);
  const together = overlapCopy(crew, "verdict");
  if (together) push("danger", together);

  const lastTen = list.slice(0, 10);
  const lateBad = lastTen.filter((c) => c.verdict === "bad").length;
  const lateKnown = lastTen.filter((c) => c.verdict !== "unknown").length;
  if (lateBad >= 3) push("danger", buyerRecordCopy(lateBad, lastTen.length));
  else if (lateBad) push("careful", buyerRecordCopy(lateBad, lastTen.length));
  else if (lateKnown) push("ok", `${lateKnown} of the latest buyers ${lateKnown === 1 ? "has" : "have"} a record, none of them bad`);

  const danger = flags.filter((f) => f.level === "danger").length;
  const careful = flags.filter((f) => f.level === "careful").length;
  const pending = VERDICT_INPUTS.some((name) => reads[name].state === "pending");
  const missing = VERDICT_INPUTS.filter((name) => reads[name].state === "failed");
  const not_in_time = missing.filter((name) => late(reads[name]));
  // Danger and a real caution still lead. Anything short of that, with an input missing, is PARTLY READ —
  // never NO RED FLAGS. A still-null input stays READING; it is not treated as a clean miss.
  const level: VerdictLevel =
    danger || careful >= 2 ? "danger" : careful ? "careful" : pending ? "reading" : missing.length ? "partial" : flags.length ? "ok" : "unknown";
  const order: Level[] = ["danger", "careful", "ok"];
  return {
    level,
    flags: flags.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level)),
    pending,
    verdict_complete: !pending && missing.length === 0,
    missing,
    not_in_time,
  };
}

/** One line for server logs. Durations and outcome only — never a URL, key, or env value. */
export function logRead(input: VerdictInput | "insiders", ok: boolean, ms: number, cached = false): void {
  console.log(JSON.stringify({ event: "read_ms", input, ok, ms, cached }));
}
