/**
 * R4 share sheet: no @handles, no NO RED FLAGS while an input is missing,
 * and the poster is wide enough for a phone timeline.
 */
import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement, ReactNode } from "react";
import ShareSheet from "../src/components/trading-card/ShareSheet";
import { shareSheetImage } from "../src/components/trading-card/ShareImage";
import {
  SHARE_WIDTH,
  buildShareSheet,
  shareFooter,
  shareInsiderLines,
  shareSheetSvg,
  shareVisibleText,
} from "../src/lib/karma/cards/trading/share";
import { shortWallet } from "../src/lib/karma/grade-ui";
import { settleVerdict, type HolderFacts } from "../src/lib/karma/verdict-settle";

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

function textOf(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(" ");
  if (typeof node === "object" && node && "props" in node) return textOf((node as ReactElement<{ children?: ReactNode }>).props.children);
  return "";
}

const AMC = "J7bLsZcpkfky92ir8k36Munz91nHKtcDNhDy8d3Qpump";
const HUSH = "EYX45DKQCMyCf7PtMyD9kKpokE9PVThVRbtUKPQvpump";
const WALLET = "AVjEtg2ECYKXYeqdRQXvaaAZBjfTjYuSMTR4WLhKoeQN";
const now = 1_700_000_000;

const quiet = {
  state: "ok" as const,
  value: { creation: { block_time: now - 400 }, score: { points: 0, rows: [] }, others_pct: 0, slot_buyers: [], crew: [] },
};
const holders = (handle: string | null): { state: "ok"; value: HolderFacts } => ({
  state: "ok",
  value: {
    bad_pct: 22,
    good_pct: 0,
    bad: [{ wallet: WALLET, pct: 4.2, tags: ["dumps"], handle }],
  },
});

console.log("\nhandles stay off the share sheet");
const pageFlag = settleVerdict({
  dev: { state: "ok", value: "skip" },
  launch: quiet,
  callers: { state: "ok", value: [] },
  holders: holders("alice"),
});
const shareFlag = settleVerdict(
  { dev: { state: "ok", value: "skip" }, launch: quiet, callers: { state: "ok", value: [] }, holders: holders("alice") },
  { walletsOnly: true },
);
ok("the coin page can still name a handle", pageFlag.flags.some((f) => f.text.includes("@alice")));
ok("share mode uses the short wallet", shareFlag.flags.some((f) => f.text.includes(shortWallet(WALLET)) && !f.text.includes("@")));

function sheetFor(mint: string, symbol: string, name: string, theme: "dark" | "light") {
  return buildShareSheet({
    mint,
    symbol,
    name,
    verdict: shareFlag,
    launch: {
      status: "ready",
      lines: ["3 block-0 buyers also bought J7bL together in its creation block.", "SYBIL manufactured crew showed up"],
      chips: [`dev ${shortWallet(WALLET)} 4.2%`],
    },
    insiders: {
      status: "ready",
      lines: shareInsiderLines({
        holders: [{ wallet: WALLET, pct_supply: 4.2 }],
        holder_entry: { entries: [{ wallet: WALLET, after_launch_s: 40 }] },
        sibling_overlap: { siblings: [{ wallets: [{ wallet: WALLET }] }] },
        dev: { holds_pct: 1.5 },
      }).lines,
    },
    readAt: now,
    theme,
  });
}

for (const [label, model] of [
  ["$AMC", sheetFor(AMC, "AMC", "American Coin", "dark")],
  ["$h◡sh", sheetFor(HUSH, "h◡sh", "hush", "light")],
] as const) {
  const svg = shareSheetSvg(model);
  const html = renderToStaticMarkup(<ShareSheet model={model} />);
  const png = textOf(shareSheetImage(model));
  const blob = [shareVisibleText(model), svg, html, png].join("\n");
  ok(`${label} sheet has no @`, !blob.includes("@"), blob.match(/@.+/g)?.join(" | ") ?? "");
  ok(`${label} svg is ${SHARE_WIDTH}px`, svg.includes(`width="${SHARE_WIDTH}"`) && SHARE_WIDTH >= 1960);
  ok(`${label} names the ticker`, shareVisibleText(model).includes(label === "$AMC" ? "$AMC" : "$h◡sh"));
  ok(`${label} footer stamps the read`, model.footer === "read at 22:13 (UTC) · karmawtf.app");
  ok(`${label} voice drops manufactured and sybil`, !/manufactured|sybil/i.test(shareVisibleText(model)));
  ok(`${label} does not call the coin clean or safe`, !/\b(clean|safe)\b/i.test(shareVisibleText(model)));
  ok(`${label} html has no nav, dock, or who-bought`, !/WHO BOUGHT|WHO HOLDS|KARMA IS READING|tick-band/i.test(html));
  ok(`${label} png text matches the sheet`, png.includes(model.word) && png.includes(model.footer) && png.includes("THE LAUNCH") && png.includes("INSIDERS STILL IN"));
}

console.log("\nmissing input cannot become NO RED FLAGS");
const missing = buildShareSheet({
  mint: AMC,
  symbol: "AMC",
  name: "American Coin",
  verdict: settleVerdict(
    { dev: { state: "ok", value: "skip" }, launch: quiet, callers: { state: "ok", value: [] }, holders: { state: "failed", reason: "holders not scanned yet" } },
    { walletsOnly: true },
  ),
  launch: { status: "not-read", why: "no stored launch read" },
  insiders: { status: "couldnt", why: "the holder read didn't finish" },
  readAt: now,
});
const missingText = shareVisibleText(missing);
ok("a missing holder read is not NO RED FLAGS", missing.word !== "NO RED FLAGS" && !missingText.includes("NO RED FLAGS"));
ok("a missing section says not read", missingText.includes("not read:"));
ok("a failed section says couldn't read", missingText.includes("couldn't read:"));
ok("the sheet is not blank", missing.launchNote != null && missing.insiderNote != null && missing.word.length > 0);

console.log("\npng route does not start a fresh scan");
const route = readFileSync("src/app/api/coin/[mint]/share/route.ts", "utf8");
const assemble = readFileSync("src/lib/karma/share-assemble.ts", "utf8");
ok("the route does not scan", !/scanCoinLive|takeCoin|getScan\(/.test(route));
ok("assemble does not scan", !/scanCoinLive|takeCoin|getScan|runLaunchJob|devReport\(/.test(assemble));
ok("footer helper keeps the zone", shareFooter(now, "UTC").includes("(UTC)"));

if (failures.length) {
  console.error(`\n${failures.length} failed`);
  process.exit(1);
}
console.log(`\n${pass} passed`);
