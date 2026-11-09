/**
 * Sleuth attributions stay third-party. A wallet in seed/sleuth_attributions.json never becomes a
 * confirmed caller wallet, even if a caller forces first-person proof, and it is not merged into the
 * coin page's own linked-wallet tags.
 *
 *   npm test
 */
import { readFileSync } from "node:fs";
import { identityFor } from "../src/lib/karma/data";
import { attachSleuth, type CoinNow } from "../src/lib/karma/coin-now";
import {
  attributedAddresses,
  confirmedCallerWallets,
  isConfirmedCallerWallet,
  relatedReports,
  reportsFor,
  sleuthChipFor,
  sleuthReports,
  splitList,
  unresolvedNotes,
} from "../src/lib/karma/sleuth-attributions";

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

const CUPSEY_PUBLIC = "6DQAGJT7VZPVBsuG4kn3AvpyHCEi7B2RFFvMZdbqQqqP";
const CUPSEY_OPS = "suqh5sHtr8HyJ7q8scBimULPkPpA557prMG47xCHQfK";
const ETHAN_PUBLIC = "6yVb4pxNwDfr6rovwNnBg3SyKSvDcHGD4WdFPN1JJBqm";
const ETHAN_SIDE = "CLiXvfYSJtG5SJTCWyLvXKtDag9pJiA4vSWZGgSKP19X";
const DEPLOYER = "3z4vj1nAujLnciPgZaGz4VYecZa6gbYUg3Yr9MoyuiMG";
const KIMCHI = "ECCKBDWX3MkEcf3bULbLBb9FvrEQLsmPMFTKFpvjzqgP";
const SOLSTICE_PUBLIC = "4ugDhHJ8XDXAeABmrNmGffFaLbJb9BkPyiFGVSV9ocwo";
const SOLSTICE_SEED = "GrD2umbfEBjQKFPDQvmmYNQ5eyRL9SAdWJj9FFMyeaDN";
/** A wallet outside this file. Confirmation of it is not granted by the sleuth module; the flag is the caller's. */
const OUTSIDE = "2T5NgDDidkvhJQg8AHDi74uCFwgp25pYFMRZXBaCUNBH";

const raw = readFileSync("seed/sleuth_attributions.json", "utf8");
const reports = sleuthReports();
const attributed = attributedAddresses();

check("named crews, no unnamed leads", reports.map((r) => r.entity), ["Cupsey", "0xEthan", "Anglio", "Solstice", "Kimchi", "Banks", "naseem", "Hayden Davis / Kelsier", "Broox Bauer / Axiom", "SHAR"]);
check("no leads list in the file", raw.includes("leads_not_accusations"), false);
check("no failed-evidence dump", raw.includes("failed_evidence_bar"), false);
check("ZachXBT is not a source for the Cupsey report", JSON.stringify(reports[0]).toLowerCase().includes("zachxbt"), false);
check("Kimchi handle is the one the sweep named", reports.find((r) => r.entity === "Kimchi")?.handles, ["kimchi1x"]);

for (const r of reports) {
  check(`${r.entity} allegation is the source's`, r.allegation.startsWith(`${r.source} alleges`), true);
  check(`${r.entity} confidence`, ["high", "medium", "low"].includes(r.confidence), true);
  for (const f of r.figures) check(`${r.entity} figure ${f.label} is labeled`, f.source, r.source);
  for (const c of r.coins) check(`${r.entity} $${c.ticker} mint is empty or a full address`, c.mint == null || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(c.mint), true);
  for (const w of r.wallets) {
    check(`${w.address.slice(0, 6)} is third-party`, w.attribution, "third_party");
    check(`${w.address.slice(0, 6)} has no first-person proof`, w.first_person_proof, false);
    check(`${w.address.slice(0, 6)} stored only as an existing address`, w.source_verification, "VERIFIED");
  }
}

check("Cupsey confidence", reports[0].confidence, "high");
check("Ethan confidence", reports[1].confidence, "high");
check("Anglio confidence", reports[2].confidence, "medium");
check("Solstice confidence", reports[3].confidence, "medium");
check("Kimchi confidence", reports[4].confidence, "medium");
check("37 full addresses", attributed.length, 37);
check("Cupsey no longer stores the two failed prefixes", reports[0].unresolved.length, 1);
check("resolved Cupsey wallets carry the Karma label", reports[0].wallets.filter((w) => w.resolution_label).length, 19);
check("resolved label is not a source-published address", reports[0].wallets.find((w) => w.resolution_method === "funding-edge")?.resolution_label, "resolved by Karma from Bubblemaps' diagram via on-chain evidence");
check("4GT3UK is not stored", raw.includes("4GT3UK"), false);
check("2JAvAB is not stored", raw.includes("2JAvAB"), false);
check("OCR mint list is not stored", raw.includes("DVFwM3BQTCnjU5fVdb9vapC9RCHpoQqn5Lgdf8AzBWe4"), false);
check("Anglio side wallets are a count, not addresses", reports[2].unresolved.map((n) => n.prefix), [null]);
check("no prefix is a full address", unresolvedNotes().every((n) => n.prefix == null || n.prefix.length <= 8), true);
check("prefixes are absent from the address list", attributed.includes("FxN3VZ") || attributed.includes("FLZLbH"), false);

const forced = attributed.map((address) => ({ address, firstPersonProof: true }));
check("attributed wallets never count as confirmed", confirmedCallerWallets(forced), []);
check("a prefix cannot be confirmed", confirmedCallerWallets([{ address: "FxN3VZ", firstPersonProof: true }]), []);
check("no proof is not confirmed", isConfirmedCallerWallet(OUTSIDE, false), false);
check(
  "merging attributions into a first-person wallet adds none of them",
  confirmedCallerWallets([{ address: OUTSIDE, firstPersonProof: true }, ...forced]),
  [OUTSIDE],
);
for (const address of [CUPSEY_PUBLIC, CUPSEY_OPS, ETHAN_PUBLIC, ETHAN_SIDE, DEPLOYER, KIMCHI, SOLSTICE_PUBLIC]) {
  check(`${address.slice(0, 6)} stays unconfirmed`, isConfirmedCallerWallet(address, true), false);
}

check("Ethan seed listing is untouched", identityFor(ETHAN_PUBLIC)?.verified, true);
check("Cupsey public seed listing is still not verified", identityFor(CUPSEY_PUBLIC)?.verified ?? false, false);
check("Solstice seed wallet is a different address", attributed.includes(SOLSTICE_SEED), false);
check("Solstice handle still finds the report", reportsFor(SOLSTICE_SEED, "The__Solstice").map((r) => r.entity), ["Solstice"]);
check("ops wallet finds Cupsey only", reportsFor(CUPSEY_OPS, null).map((r) => r.entity), ["Cupsey"]);
check("Kimchi wallet finds Kimchi", reportsFor(KIMCHI, null).map((r) => r.entity), ["Kimchi"]);
check("an unrelated wallet finds nothing", reportsFor(OUTSIDE, "untaxxable"), []);

const chip = sleuthChipFor(CUPSEY_OPS);
check("chip names the source", chip?.source, "Bubblemaps");
check("chip does not claim Karma found it", chip?.label, "an operational wallet tied to @Cupseyy");

const stub = {
  holders: [{ wallet: CUPSEY_OPS, pct: 1, handle: null, verdict: "unknown", tags: [], in_after_s: null, via: null, entry_mcap: null, day: null, links: ["first hour"] }],
  linked: { [CUPSEY_OPS]: ["the dev"] },
  insiders: [],
  graded: {},
  dissection: null,
  timeline: null,
  age_s: null,
  holders_n: null,
  scanned_at: 0,
} as CoinNow;
const stamped = attachSleuth(stub);
check("sleuth chip is not merged into linked wallets", stamped.linked[CUPSEY_OPS], ["the dev"]);
check("holder's own links stay", stamped.holders[0].links, ["first hour"]);
check("chip sits beside them", stamped.sleuth?.[CUPSEY_OPS]?.[0]?.label, "an operational wallet tied to @Cupseyy");

const cupsey = reports.find((r) => r.entity === "Cupsey")!;
const related = relatedReports([cupsey]).map((r) => r.entity);
check("series lists the other crews, not itself", related, ["0xEthan", "Anglio", "Solstice", "Kimchi", "Banks", "naseem"]);
check("a report with no series is not cross-listed", relatedReports([{ id: "lone", series: null }]).map((r) => r.id), []);
check("a different series does not pull this file in", relatedReports([{ id: "other-source", series: "somewhere-else" }]), []);
check("long lists split instead of rendering whole", splitList([1, 2, 3, 4, 5], 2), { shown: [1, 2], rest: [3, 4, 5] });

for (const f of ["src/app/w/[wallet]/SleuthReports.tsx", "src/lib/karma/sleuth-attributions.ts", "src/app/coin/[mint]/CoinNow.tsx"]) {
  const src = readFileSync(f, "utf8");
  check(`${f} does not name a source`, src.includes("Bubblemaps"), false);
  check(`${f} does not name a crew`, /Cupsey/i.test(src), false);
}

for (const f of ["src/lib/karma/registry.ts", "src/lib/karma/linked-wallets.ts", "src/lib/karma/engine/rules.ts", "src/lib/karma/callouts.ts"]) {
  check(`${f} does not score sleuth wallets`, readFileSync(f, "utf8").includes("sleuth-attributions"), false);
}

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
