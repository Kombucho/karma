/**
 * v4 vs v5 on the corpus. (1) Grade distribution and movers. (2) Held-out: grade each caller on the early half of
 * their calls, then read what the later half did to followers.
 *   npx tsx scripts/compare-v5.ts
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { gradeWithFloor, hadTwoXShot, isBadForFollower, isCallerLoss, isDumped, isRuggedForTrust, karmaTrust, scoredTrust, shrink } from "../src/lib/karma/engine/rules";
import { TRUST_PRIORS } from "../src/lib/karma/scoring.config";

type T = Parameters<typeof scoredTrust>[0][number];
const DIR = path.join(process.cwd(), "validation");
const G = ["S", "A", "B", "C", "D", "F"];
const v4 = (toks: T[]) => {
  const n = toks.length;
  const r = (f: (t: T) => boolean) => toks.filter(f).length / n;
  const d = r(isDumped), rg = r(isRuggedForTrust), w = r(hadTwoXShot), l = r(isCallerLoss);
  const k = karmaTrust({ dumpRate: d, rugRate: rg, n, winRate: w, lossRate: l });
  return gradeWithFloor(k, shrink(d, n, TRUST_PRIORS.dump), shrink(rg, n, TRUST_PRIORS.rug), shrink(l, n, TRUST_PRIORS.loss)).grade;
};
const dist4: Record<string, number> = {}, dist5: Record<string, number> = {};
const movers: Array<{ who: string; n: number; a: string; b: string; why: string }> = [];
const held: Record<string, Record<string, number[][]>> = { v4: {}, v5: {} };
const named: Record<string, string> = { HyYNVYmnFmi87NsQqWzLJhUTPBKQUfgfhdbBa554nMFF: "@shitoshi__", "5B52w1ZW9tuwUduueP5J7HXz5AcGfruGoX6YoAudvyxG": "@Yennii56" };
for (const f of readdirSync(DIR).filter((x) => x.endsWith(".json"))) {
  const d = JSON.parse(readFileSync(path.join(DIR, f), "utf8"));
  const m = new Map<string, T>();
  for (const t of d.tokens ?? []) if (t.status === "scored" && (!m.has(t.mint) || (t.entry_time ?? 0) < (m.get(t.mint)!.entry_time ?? 0))) m.set(t.mint, t);
  const toks = [...m.values()].sort((a, b) => (a.entry_time ?? 0) - (b.entry_time ?? 0));
  const t5 = scoredTrust(toks);
  if (!t5) continue;
  const g4 = d.trust?.grade ?? v4(toks);
  dist4[g4] = (dist4[g4] ?? 0) + 1;
  dist5[t5.grade] = (dist5[t5.grade] ?? 0) + 1;
  const who = named[d.wallet] ?? (d.handle ? `@${d.handle}` : d.wallet.slice(0, 6));
  if (named[d.wallet]) console.log(`${who}: v4 ${g4} → v5 ${t5.grade} (${t5.karma}) · ${t5.verdict}${t5.floor ? ` [capped: ${t5.floor}]` : ""}`);
  if (g4 !== t5.grade) movers.push({ who, n: toks.length, a: g4, b: t5.grade, why: t5.verdict + (t5.floor ? ` [${t5.floor}]` : "") });
  if (toks.length >= 8) {
    const h = toks.length >> 1;
    const early = toks.slice(0, h), late = toks.slice(h);
    const e5 = scoredTrust(early);
    const later = [late.filter(isDumped).length / late.length, late.filter(isBadForFollower).length / late.length, late.filter(hadTwoXShot).length / late.length];
    for (const [k, g] of [["v4", v4(early)], ["v5", e5?.grade ?? "–"]] as const) (held[k][g] ??= []).push(later);
  }
}
console.log(`\ngrades   ${G.join("    ")}`);
console.log(`v4     ${G.map((g) => String(dist4[g] ?? 0).padStart(5)).join("")}`);
console.log(`v5     ${G.map((g) => String(dist5[g] ?? 0).padStart(5)).join("")}`);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
console.log(`\nheld-out (graded on early half, read on later half): callers · later sold into you · later bad for followers · later 2×`);
for (const k of ["v4", "v5"]) for (const g of G) {
  const xs = held[k][g];
  if (!xs?.length) continue;
  console.log(`  ${k} ${g}  ${String(xs.length).padStart(3)}   ${mean(xs.map((x) => x[0])).toFixed(3)}   ${mean(xs.map((x) => x[1])).toFixed(3)}   ${mean(xs.map((x) => x[2])).toFixed(3)}`);
}
const step = (a: string, b: string) => Math.abs(G.indexOf(a) - G.indexOf(b));
console.log(`\n${movers.length} wallets change grade; biggest:`);
for (const x of movers.sort((p, q) => step(q.a, q.b) - step(p.a, p.b) || q.n - p.n).slice(0, 12)) console.log(`  ${x.who.padEnd(18)} n=${String(x.n).padStart(3)} ${x.a} → ${x.b}  ${x.why}`);
