/**
 * An unfinished trade walk is not a cold wallet. A finished walk that found no swap still is.
 *
 *   npm test
 */
import { readFileSync } from "node:fs";
import { NOT_SCANNED_VERDICT, behaviorNotScanned } from "../src/lib/karma/engine/fingerprint";

let pass = 0;
const failures: string[] = [];

function check(name: string, got: unknown, want: unknown) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) {
    pass++;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(`${name}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`);
    console.log(`  ✗ ${name}\n      got  ${JSON.stringify(got)}\n      want ${JSON.stringify(want)}`);
  }
}

check("a walk that stopped with no trades was not scanned", behaviorNotScanned(false, 0), true);
check("a finished walk with no trades is a real empty read", behaviorNotScanned(true, 0), false);
check("a partial walk that already found trades is a read", behaviorNotScanned(false, 3), false);
check("the unfinished verdict does not call the wallet cold", NOT_SCANNED_VERDICT.toLowerCase().includes("cold"), false);
check("the unfinished verdict does not claim no trades", NOT_SCANNED_VERDICT.toLowerCase().includes("no trades on record"), false);
check("the unfinished verdict says it wasn't scanned", NOT_SCANNED_VERDICT.includes("wasn't scanned"), true);

const card = readFileSync("src/app/w/[wallet]/BehaviorCard.tsx", "utf8");
check("the card branches on an unfinished empty read", card.includes("read.complete === false && read.n_trades === 0"), true);
check("the card can say the wallet was not scanned", card.includes("NOT SCANNED"), true);

const route = readFileSync("src/app/api/behavior/[wallet]/route.ts", "utf8");
check("an unfinished empty read is not cached for the hour", route.includes("behaviorNotScanned"), true);

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
