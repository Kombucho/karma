/**
 * The second-leg study stays Karma's own behavioural read. Cluster 2 is shown at its union
 * rate, the wallets are not sleuth attributions, and nothing here becomes a caller grade.
 *
 *   npm test
 */
import { readFileSync } from "node:fs";
import { attributedAddresses, isConfirmedCallerWallet, reportsFor } from "../src/lib/karma/sleuth-attributions";
import {
  groupRate,
  groupsForMint,
  groupsForWallet,
  hitLabel,
  memberOf,
  ownRecord,
  secondLegStudy,
  shownText,
} from "../src/lib/karma/second-leg";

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

const study = secondLegStudy();
const cluster = study.groups.find((g) => g.id === "cluster_2_midrange_overlap")!;
const pair = study.groups.find((g) => g.id === "pair_3fuga_AxQR")!;
const lockstep = study.groups.find((g) => g.id === "pair_A49D_ATDq")!;
const funderGroup = study.groups.find((g) => g.id === "funder_GVNUoS")!;
const raw = readFileSync("seed/second_leg_study.json", "utf8");
const shown = shownText();
const members = study.groups.flatMap((g) => g.members.map((m) => m.address));
const attributed = new Set(attributedAddresses());

check("dated static export", study.date, "2026-11-21");
check("source names Karma", study.source.startsWith("Karma's own second-leg study"), true);
check("method is in the file", study.method.includes("Bonferroni") && study.method.includes("union"), true);
check("label is our own read", study.label.includes("Not an allegation of wrongdoing"), true);
check("not phrased as an allegation", study.label.includes("alleges"), false);
check("four clusters", study.groups.map((g) => g.id), [
  "cluster_2_midrange_overlap",
  "pair_3fuga_AxQR",
  "pair_A49D_ATDq",
  "funder_GVNUoS",
]);

check("base rate is 283/501", hitLabel(study.base.second_leg, study.base.coins), "283/501 (56.5%)");
check("overall null, 2,372 wallets", study.overall.recurring_wallets, 2372);
check("none after Bonferroni", study.overall.bonferroni, 0);
check("none after FDR", study.overall.fdr, 0);
check("overall text states the null", study.overall.summary.includes("none beat the 56.5% base rate"), true);

check("cluster 2 union is 21/27", groupRate(cluster), "21/27 (77.8%)");
check("cluster 2 line uses that rate", cluster.line.includes("21 of 27") && cluster.line.includes("77.8%"), true);
check("cluster 2 is related solid", cluster.related, "solid");
check("cluster 2 second-leg signal is suggestive", cluster.second_leg, "suggestive");
check("cluster 2 has ten members and one funder", [cluster.members.length, cluster.shared_funder], [10, "B5L4oBEU9XgzkBRMFPB6DhyiewStEeKkMLnhfF4J95GS"]);
check("shuffle is about 5.3% and 2.6%", cluster.permutation, { n: 1000, median_share: 0.053, union_share: 0.026 });
check("mostly before July 2026", cluster.summary.includes("23 of the 27 coins") && cluster.summary.includes("9 July 2026") && cluster.summary.includes("18 of those 23"), true);
check("early and late splits", [cluster.early, cluster.late], [{ n: 23, n_sl: 18 }, { n: 4, n_sl: 3 }]);
check("shown text does not lead with 87.5", shown.includes("87.5"), false);
check("shown text is not a picker score", shown.toLowerCase().includes("picker"), false);
check("file does not store the biased median", raw.includes("87.5") || raw.includes("0.875"), false);

check("lockstep pair without a shared funder", [pair.related, pair.second_leg, pair.shared_funder, groupRate(pair)], ["suggestive", "suggestive", null, "19/26 (73.1%)"]);
check("funded pair is solid and the rate is noise", [lockstep.related, lockstep.second_leg, groupRate(lockstep), lockstep.shared_funder], ["solid", "noise", "19/30 (63.3%)", "6drPwX2oQ7xq1re4N4o5UCrSu7Dm2zc6Cb9w8Sfk2yPZ"]);
check("funder trio is below the base rate", [funderGroup.related, funderGroup.second_leg, groupRate(funderGroup)], ["solid", "noise", "31/65 (47.7%)"]);

const only = "2mLhEKejvE82ztboki4NzdZYSYwkKK57LbYNGBMFpump";
const several = "APuHvJfKUckaxZug1QGE4mPELEMV5s8JyCMcBT2fpump";
check("a cluster-2 coin finds that cluster", groupsForMint(only).map((g) => g.id), ["cluster_2_midrange_overlap"]);
check("a shared coin finds every cluster that bought it", groupsForMint(several).map((g) => g.id), ["cluster_2_midrange_overlap", "pair_3fuga_AxQR", "pair_A49D_ATDq"]);
check("an unrelated mint finds nothing", groupsForMint("So11111111111111111111111111111111111111112"), []);

const member = cluster.members[1];
check("a member opens their cluster", groupsForWallet(member.address).map((g) => g.id), ["cluster_2_midrange_overlap"]);
check("the shared funder opens the same cluster", groupsForWallet(cluster.shared_funder!).map((g) => g.id), ["cluster_2_midrange_overlap"]);
check("own record stays the wallet's fraction", ownRecord(member), `${member.second_leg}/${member.coins}`);
check("the page can tell a member from the funder", memberOf(cluster, member.address)?.address, member.address);
check("a stranger is not in the study", groupsForWallet("2T5NgDDidkvhJQg8AHDi74uCFwgp25pYFMRZXBaCUNBH"), []);

check("17 wallets, none in the sleuth file", members.filter((a) => attributed.has(a)).length, 0);
for (const address of members) {
  check(`${address.slice(0, 4)} is not a confirmed caller`, isConfirmedCallerWallet(address, false), false);
  check(`${address.slice(0, 4)} has no sleuth report`, reportsFor(address).length, 0);
}

const ui = readFileSync("src/components/SecondLegStudy.tsx", "utf8");
check("both verdicts are labeled", ui.includes("RELATED WALLETS") && ui.includes("SECOND-LEG SIGNAL"), true);
check("the panel is not a sleuth allegation", ui.includes("alleges"), false);
check("wallet addresses link into Karma", ui.includes('href={`/w/${address}`}'), true);
check("the wallet panel stays out of the caller-card image", ui.includes("data-share-skip"), true);

for (const f of [
  "src/lib/karma/registry.ts",
  "src/lib/karma/linked-wallets.ts",
  "src/lib/karma/engine/rules.ts",
  "src/lib/karma/callouts.ts",
  "src/lib/karma/sleuth-attributions.ts",
  "src/lib/karma/cards/model.ts",
]) {
  check(`${f} does not grade this study`, readFileSync(f, "utf8").includes("second-leg"), false);
}

console.log(`\n${pass} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
