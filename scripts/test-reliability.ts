/**
 * Reliability pack: a timed-out input is a failed payload, and that payload cannot become NO RED FLAGS.
 * Launch status is decided before any chain walk. The insiders section is always present.
 */
import type { LaunchCheck } from "../src/lib/karma/sources/launch-check";
import { LAUNCH_ELSEWHERE, LAUNCH_TOO_FAR, LAUNCH_UNREADABLE, NOT_IN_TIME } from "../src/lib/karma/read-copy";
import { insidersSection } from "../src/lib/karma/insiders-section";
import { launchpadFromDex, launchStatusFromCheck, resolveLaunch } from "../src/lib/karma/launch-status";
import { deadlinePayload, flagMark, settleVerdict, VERDICT_WORD, type BuyerFacts, type LaunchFacts } from "../src/lib/karma/verdict-settle";
import { LAUNCH_CHEAP_MAX_AGE_S, VERDICT_LIMITS_MS } from "../src/lib/karma/verdict-limits";

let pass = 0;
const failures: string[] = [];
function ok(name: string, cond: boolean, detail = "") {
  if (cond) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(`${name} ${detail}`);
    console.log(`  ✗ ${name} ${detail}`);
  }
}

const now = Math.floor(Date.now() / 1000);
const skip = { state: "ok" as const, value: "skip" as const };
const noBuyers = { state: "ok" as const, value: [] as BuyerFacts[] };
const quiet: LaunchFacts = {
  creation: { block_time: now - 120 },
  score: { points: 0, rows: [] },
  others_pct: 0,
  slot_buyers: [],
  crew: [],
};
const quietRead = { state: "ok" as const, value: quiet };
const holdersOk = { state: "ok" as const, value: { bad_pct: 0, good_pct: 0 } };

console.log("\nR6 timeout writes a failed payload");
const open = deadlinePayload(1000, VERDICT_LIMITS_MS.holders);
const closed = deadlinePayload(VERDICT_LIMITS_MS.holders, VERDICT_LIMITS_MS.holders);
ok("inside the budget the input stays unset", open === null);
ok("at the budget the payload is available false", !!closed && closed.available === false && closed.timed_out === true);
ok("the payload names the miss", closed?.reason === NOT_IN_TIME);

const pending = settleVerdict({ dev: skip, launch: quietRead, callers: noBuyers, holders: { state: "pending" } });
ok("a null holder read stays pending", pending.pending === true && pending.level === "reading");
ok("a null holder read is not NO RED FLAGS", VERDICT_WORD[pending.level] !== "NO RED FLAGS");
ok("pending is not complete", pending.verdict_complete === false);

const timed = settleVerdict({
  dev: skip,
  launch: quietRead,
  callers: noBuyers,
  holders: { state: "failed", reason: closed!.reason, timed_out: true },
});
ok("timeout plus a quiet launch is PARTLY READ", timed.level === "partial" && VERDICT_WORD[timed.level] === "PARTLY READ");
ok("timeout never yields NO RED FLAGS", VERDICT_WORD[timed.level] !== "NO RED FLAGS");
ok("timeout sets verdict_complete false", timed.verdict_complete === false);
ok("timeout lists holders in missing", timed.missing.includes("holders") && timed.not_in_time.includes("holders"));

const bothLate = settleVerdict({
  dev: skip,
  launch: quietRead,
  callers: { state: "failed", reason: NOT_IN_TIME, timed_out: true },
  holders: { state: "failed", reason: NOT_IN_TIME, timed_out: true },
});
ok("grey line names the late inputs", bothLate.not_in_time.join(", ") === "callers, holders");

const unscanned = settleVerdict({
  dev: skip,
  launch: quietRead,
  callers: noBuyers,
  holders: { state: "failed", reason: "holders not scanned yet" },
});
ok("a holder miss that is not a timeout is still not NO RED FLAGS", unscanned.level === "partial" && VERDICT_WORD[unscanned.level] !== "NO RED FLAGS");
ok("a plain miss is missing but not 'not read in time'", unscanned.missing.includes("holders") && unscanned.not_in_time.length === 0);

const danger = settleVerdict({
  dev: skip,
  launch: {
    state: "ok",
    value: { ...quiet, score: { points: 60, rows: [] }, others_pct: 25 },
  },
  callers: noBuyers,
  holders: { state: "failed", reason: NOT_IN_TIME, timed_out: true },
});
ok("a real danger still leads when another input timed out", danger.level === "danger" && VERDICT_WORD[danger.level] === "DANGER");
ok("danger with a miss is not complete", danger.verdict_complete === false && danger.missing.includes("holders"));

const settled = settleVerdict({ dev: skip, launch: quietRead, callers: noBuyers, holders: holdersOk });
ok("every input present can be NO RED FLAGS", settled.level === "ok" && settled.verdict_complete === true && settled.missing.length === 0);
ok("a quiet creation block does not get a check mark", settled.flags.some((f) => f.text.includes("creation block") && f.mark === "·"));

const old = settleVerdict({
  dev: { state: "ok", value: { is_dev: true, launches: 4, trust: { grade: "B", verdict: "Steady." } } },
  launch: {
    state: "ok",
    value: {
      creation: { block_time: now - 2 * 86_400 },
      score: { points: 30, rows: [{ label: "Other wallets bought in the creation slot", fired: true }] },
      others_pct: 4,
      slot_buyers: [],
      crew: [],
    },
  },
  callers: noBuyers,
  holders: holdersOk,
});
const aged = old.flags.find((f) => f.text.includes("insiders"));
ok("an old launch flag drops to ok", aged?.level === "ok" && aged.text.startsWith("at launch"));
ok("an insider flag does not get a check mark", !!aged && aged.mark === "·" && flagMark("ok", aged.text) === "·");
const devFlag = old.flags.find((f) => f.text.includes("the dev has a"));
ok("a dev record can still get a check mark", devFlag?.mark === "✓");

console.log("\nR7 launch status");
const cached = { not_evaluated: [], creation: { block_time: now - 500, fee_payer: "dev", signature: "s", slot: 1, third_party_sol: [] }, launchpad: "pump.fun" } as unknown as LaunchCheck;
const hit = resolveLaunch({ cached, job: null, now: Date.now(), limitMs: VERDICT_LIMITS_MS.launch, mintLooksPump: true });
ok("a finished read is done without starting another walk", hit.http.status === "done" && hit.http.available === true && hit.start !== true && hit.check === cached);
const again = resolveLaunch({ cached, job: { status: "reading", started_at: Date.now() }, now: Date.now(), limitMs: VERDICT_LIMITS_MS.launch });
ok("a cached read wins over a reading row", again.http.status === "done" && again.start !== true);

const elsewhere = resolveLaunch({ cached: null, job: null, now: Date.now(), limitMs: VERDICT_LIMITS_MS.launch, dex: "meteora-dbc", mintLooksPump: false });
ok("another launchpad fails in plain words", elsewhere.http.status === "failed" && elsewhere.http.reason === LAUNCH_ELSEWHERE && elsewhere.start !== true);
ok("pump and LaunchLab dexes are supported", launchpadFromDex("pump-fun") === "supported" && launchpadFromDex("raydium-launchlab") === "supported");

const reading = resolveLaunch({ cached: null, job: null, now: 1_000, limitMs: VERDICT_LIMITS_MS.launch, mintLooksPump: true });
ok("a cold pump coin starts a background read", reading.http.status === "reading" && reading.start === true);
const still = resolveLaunch({ cached: null, job: { status: "reading", started_at: 1_000 }, now: 1_000 + 5_000, limitMs: VERDICT_LIMITS_MS.launch });
ok("a fresh reading row does not start a second walk", still.http.status === "reading" && still.start !== true);
const late = resolveLaunch({ cached: null, job: { status: "reading", started_at: 1_000 }, now: 1_000 + VERDICT_LIMITS_MS.launch, limitMs: VERDICT_LIMITS_MS.launch });
ok("a reading row past its budget fails with a reason", late.http.status === "failed" && late.http.available === false && late.http.reason === NOT_IN_TIME);

const tooFar = launchStatusFromCheck({ ...cached, not_evaluated: [LAUNCH_TOO_FAR], creation: { ...cached.creation!, block_time: now - LAUNCH_CHEAP_MAX_AGE_S - 10 } });
ok("a block past the cheap window says so", tooFar.status === "failed" && tooFar.reason === LAUNCH_TOO_FAR);
const unread = launchStatusFromCheck({ ...cached, not_evaluated: [LAUNCH_UNREADABLE], creation: { ...cached.creation!, block_time: now - LAUNCH_CHEAP_MAX_AGE_S - 10 } });
ok("an unreadable old block uses the same plain reason", unread.reason === LAUNCH_TOO_FAR);

console.log("\nR8 insiders section");
const scanning = insidersSection({ state: "scanning" });
const failed = insidersSection({ state: "failed", reason: "rpc down" });
const empty = insidersSection({ state: "ready", groups: [] });
const ready = insidersSection({ state: "ready", groups: [{ label: "The dev", wallets: 1, pct: 2, note: "the deployer's own bag" }] });
ok("no scan still returns a section", scanning.state === "scanning" && scanning.line === "holders not scanned yet · scanning…");
ok("a failed scan names the reason", failed.line === "couldn't scan holders: rpc down");
ok("a ready read with no groups still returns the section", empty.state === "ready" && empty.line !== null && empty.groups.length === 0);
ok("groups come through on a ready section", ready.groups.length === 1 && ready.line === null);

console.log("\nresult");
if (failures.length) {
  console.log(`\n${failures.length} failed, ${pass} passed`);
  process.exit(1);
}
console.log(`\n${pass} passed`);
