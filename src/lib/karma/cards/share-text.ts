import { TRUST_PRIORS, GRADE_TITLES } from "@/lib/karma/scoring.config";
import type { CallerCounts } from "./model";

/**
 * The post that goes with a shared caller card. Not one template: every fact the record has is a
 * candidate, scored by how far it sits from the trenches' norm, and only the loud ones make the post.
 * Counts are the card's squares (one tone per call), so the post and the image say the same thing.
 * The × rates show up only when one is far enough off to be the story.
 *
 * X counts any link as 23 and an emoji as 2, so the text is kept under 280 − 24 with room to spare.
 */
export function callerShareText(m: {
  who: string;
  grade: keyof typeof GRADE_TITLES;
  karma: number;
  /** "calls", "buys", "Fomo calls" */
  unit: string;
  counts: CallerCounts;
  dumpVsMarket: number;
  rugVsMarket: number;
}): string {
  const { n, tones, typicalReturn, topReturn } = m.counts;
  const good = m.grade === "S" || m.grade === "A";
  const head = `${m.who} is a Karma ${m.grade} — ${GRADE_TITLES[m.grade]}, ${m.karma}/100.`;
  if (!n) return `${head}\n\nReceipts on KarmaWTF 👇`;

  // Each fact: what it says, and how loud it is (how many times off the norm, either way).
  // A fact that cuts against the grade (a clean stat on an F, a bad one on an S) is real but quieter.
  type Fact = { text: string; loud: number };
  const off = (k: number, p: number, higherIsGood: boolean) => {
    const r = k / n;
    const lift = Math.log((r + 0.02) / (p + 0.02));
    const flattering = higherIsGood ? lift > 0 : lift < 0;
    return Math.abs(lift) * (flattering === good ? 1 : 0.4);
  };
  const facts: Fact[] = [];

  const w = tones.win;
  const wr = w / n;
  facts.push({
    text:
      w === 0
        ? "not one gave you a 2× shot"
        : wr < TRUST_PRIORS.win.p / 2
          ? `only ${w} gave you a 2× shot`
          : wr > TRUST_PRIORS.win.p * 1.5
            ? `${w} gave you a 2× shot${ratio(w, n)}`
            : `${w} gave you a 2× shot`,
    loud: off(w, TRUST_PRIORS.win.p, true),
  });

  const d = tones.dump;
  const dr = d / n;
  facts.push({
    text:
      d === 0
        ? "not once did they sell into you"
        : dr > TRUST_PRIORS.dump.p * 1.3
          ? `${d} sold into you the moment you bought${ratio(d, n)}`
          : `${d} sold into you`,
    loud: off(d, TRUST_PRIORS.dump.p, false),
  });

  const r = tones.rug;
  const rr = r / n;
  facts.push({
    text: r === 0 ? "none rugged" : rr > TRUST_PRIORS.rug.p * 1.3 ? `${r} rugged hard${ratio(r, n)}` : `${r} rugged`,
    loud: off(r, TRUST_PRIORS.rug.p, false),
  });

  const l = tones.loss;
  if (l) facts.push({ text: `${l} just bled out${ratio(l, n)}`, loud: off(l, TRUST_PRIORS.loss.p, false) });

  // Loudest first; keep the ones that clear the bar, never fewer than two.
  facts.sort((a, b) => b.loud - a.loud);
  const picked = facts.filter((f, i) => i < 2 || f.loud > 0.35).slice(0, 3);
  // A good caller's post always says what you could have made; second, so trimming for length never cuts it.
  const doubles = facts.find((f) => f.text.includes("2× shot"))!;
  if (good && !picked.includes(doubles)) {
    picked.pop();
    picked.splice(1, 0, doubles);
  }

  // One × line, only when a rate is way off the norm (that's the headline people quote).
  const rate =
    m.rugVsMarket >= 1.4 && m.rugVsMarket >= m.dumpVsMarket
      ? `Rugs at ${x(m.rugVsMarket)} the trenches' norm.`
      : m.dumpVsMarket >= 1.4
        ? `Dumps on you at ${x(m.dumpVsMarket)} the trenches' norm.`
        : good && m.dumpVsMarket <= 0.6
          ? `Sells into followers at ${x(m.dumpVsMarket)} the trenches' norm.`
          : "";

  // What following actually did to your money: the typical call a day later, then the best case.
  let money = "";
  if (typicalReturn != null) {
    const tr = typicalReturn;
    money = `Typical follower, a day later: ${pct(tr)}.`;
    if (topReturn != null) {
      money +=
        topReturn < 0.5 && tr < 0
          ? ` Selling at the exact top: ${pct(topReturn)}.`
          : topReturn >= 1
            ? ` Sold near the top: ${pct(topReturn)}.`
            : "";
    }
  }

  const build = (facts: Fact[], withRate: boolean, withMoney: boolean) =>
    [
      head,
      [withRate && rate ? rate : "", `Over their last ${n} ${m.unit}:`, ...facts.map((f) => `- ${f.text}`)]
        .filter(Boolean)
        .join("\n"),
      withMoney ? money : "",
      "Receipts on KarmaWTF 👇",
    ]
      .filter(Boolean)
      .join("\n\n");

  // Fit X: drop the quietest fact, then the × line. The money line is the punch, it goes last.
  let f = picked;
  let withRate = true;
  let withMoney = true;
  let out = build(f, withRate, withMoney);
  while (xLength(out) > 254) {
    if (f.length > 2) f = f.slice(0, -1);
    else if (withRate && rate) withRate = false;
    else if (withMoney && money) withMoney = false;
    else break;
    out = build(f, withRate, withMoney);
  }
  return out;
}

function ratio(k: number, n: number): string {
  const r = k / n;
  if (k === n) return " (every one)";
  if (r >= 0.85) return " (almost all)";
  if (r >= 0.6) return " (most)";
  if (r >= 0.44 && r <= 0.56) return " (half)";
  if (r >= 0.3 && r <= 0.37) return " (a third)";
  return "";
}

const x = (v: number) => `${v.toFixed(1)}×`;
const pct = (v: number) => {
  const p = Math.round(v * 100);
  return p > 0 ? `+${p}%` : p < 0 ? `−${Math.abs(p)}%` : "0%";
};
/** X's weighting: emoji and other astral characters count 2. */
const xLength = (s: string) => [...s].reduce((a, c) => a + (c.codePointAt(0)! > 0xffff ? 2 : 1), 0);
