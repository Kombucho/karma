import { couldntReadLine, INSIDERS_NONE, notReadLine, verdictLead } from "../../read-copy";
import { VERDICT_WORD, type SettledVerdict } from "../../verdict-settle";
import { wrapText } from "../layout";
import { TRADING_FRAME } from "./svg";
import type { TradingModel } from "./types";
import { cardVoice, shortAddr } from "./voice";

/**
 * The postable coin read. Same foil, paper and voice as the trading card.
 * Wider than the 272px card so the verdict, the launch and who is still in
 * stay readable when X shrinks the picture onto a phone.
 */

export const SHARE_WIDTH = 1960;

const PAPER = {
  dark: { bg: "#151417", ink: "#f3f1ea", mute: "#8f8c95", rule: "#ffffff22" },
  light: { bg: "#f6f0df", ink: "#1b1a17", mute: "#6f6a5e", rule: "#1b1a1722" },
} as const;

export type ShareTheme = keyof typeof PAPER;

export interface ShareSheetModel {
  theme: ShareTheme;
  frame: TradingModel["frame"];
  ticker: string;
  name: string;
  ca: string;
  logo: string | null;
  word: string;
  lead: string | null;
  flags: Array<{ mark: string; text: string; level: "danger" | "careful" | "ok" }>;
  verdictNotes: string[];
  launchLines: string[];
  launchChips: string[];
  launchNote: string | null;
  insiderLines: string[];
  insiderNote: string | null;
  footer: string;
  /** False while a verdict input is still inside its settle budget. */
  settled: boolean;
}

const say = (s: string) => cardVoice(s).replaceAll("@", "");

export function shareFooter(unixSec: number, zone = "UTC"): string {
  if (!Number.isFinite(unixSec) || unixSec <= 0) return "read time not checked · karmawtf.app";
  const d = new Date(unixSec * 1000);
  const hh = String(d.getUTCHours()).padStart(2, "0");
  const mm = String(d.getUTCMinutes()).padStart(2, "0");
  return `read at ${hh}:${mm} (${zone}) · karmawtf.app`;
}

/** Reader's clock. The PNG stays on shareFooter, which is UTC. */
export function shareFooterLocal(unixSec: number): string {
  if (!Number.isFinite(unixSec) || unixSec <= 0) return "read time not checked · karmawtf.app";
  const d = new Date(unixSec * 1000);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  const zone = new Intl.DateTimeFormat(undefined, { timeZoneName: "short" }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value ?? "local";
  return `read at ${hh}:${mm} (${zone}) · karmawtf.app`;
}

export function shareFrame(word: string): TradingModel["frame"] {
  if (word === "DANGER") return "danger";
  if (word === "CAREFUL" || word === "COORDINATED") return "careful";
  if (word === "NO RED FLAGS") return "nrf";
  return "partial";
}

export interface ShareLaunchBuyer {
  wallet: string;
  is_dev: boolean;
  pct: number;
  exited_in_s: number | null;
  paid_jito_tip: boolean;
  seen_launches?: number;
}

export function launchChip(b: ShareLaunchBuyer): string {
  const bits = [b.is_dev ? "dev" : null, shortAddr(b.wallet), `${b.pct.toFixed(1)}%`];
  if (b.exited_in_s !== null) bits.push(`out ${b.exited_in_s}s`);
  if (b.paid_jito_tip) bits.push("jito");
  if (b.seen_launches) bits.push(`↻ ${b.seen_launches} launch${b.seen_launches === 1 ? "" : "es"}`);
  return bits.filter(Boolean).join(" ");
}

export interface ShareInsiderGroup {
  label: string;
  wallets: number;
  pct: number;
  note: string;
}

const SHARE_INSIDER = [/first hour/i, /sibling coins/i, /^the dev$/i];

/** The three insider rows the share sheet keeps. Other groups stay on the coin page. */
export function insiderLinesFromGroups(groups: ShareInsiderGroup[]): string[] {
  return groups.filter((g) => SHARE_INSIDER.some((re) => re.test(g.label))).map(insiderLine);
}

export function insiderLine(g: ShareInsiderGroup): string {
  const who = g.wallets ? `${g.wallets} still in the top holders` : "none left in the top holders";
  return say(`${g.pct.toFixed(1)}% · ${g.label} · ${who} · ${g.note}`);
}

/** First hour, sibling coins, and the dev. Other insider groups stay on the coin page. */
export function shareInsiderLines(scan: {
  holders?: Array<{ wallet: string; pct_supply: number }>;
  holder_entry?: { entries: Array<{ wallet: string; after_launch_s: number | null }> } | null;
  sibling_overlap?: { siblings?: Array<{ wallets?: Array<{ wallet: string }> }> } | null;
  dev?: { holds_pct: number } | null;
} | null): { lines: string[]; note: string | null } {
  if (!scan) return { lines: [], note: notReadLine("insiders", "holders not scanned yet") };
  const holding = new Map((scan.holders ?? []).map((h) => [h.wallet, h.pct_supply]));
  const group = (label: string, set: Set<string>, note: string): ShareInsiderGroup | null => {
    if (!set.size) return null;
    const held = [...set].filter((w) => holding.has(w));
    const pct = Math.round(held.reduce((a, w) => a + (holding.get(w) ?? 0), 0) * 100) / 100;
    return { label, wallets: held.length, pct, note };
  };
  const lines: string[] = [];
  const notes: string[] = [];
  if (!scan.holder_entry) notes.push(notReadLine("first hour", "the entry read did not run"));
  else {
    const first = new Set(scan.holder_entry.entries.filter((e) => e.after_launch_s != null && e.after_launch_s <= 3600).map((e) => e.wallet));
    const row = group("Got in within the first hour", first, "of today's top holders");
    if (row) lines.push(insiderLine(row));
  }
  if (scan.sibling_overlap == null) notes.push(notReadLine("sibling coins"));
  else {
    const crew = new Set((scan.sibling_overlap.siblings ?? []).flatMap((x) => (x.wallets ?? []).map((w) => w.wallet)));
    const row = group("Seen across sibling coins", crew, "the same wallets holding this coin's sibling launches");
    if (row) lines.push(insiderLine(row));
  }
  if (scan.dev) {
    lines.push(insiderLine({
      label: "The dev",
      wallets: scan.dev.holds_pct > 0 ? 1 : 0,
      pct: Math.round(scan.dev.holds_pct * 100) / 100,
      note: "the deployer's own bag",
    }));
  } else notes.push(say("no deployer on this scan"));
  if (!lines.length && !notes.length) lines.push(say(INSIDERS_NONE));
  return { lines, note: notes.length ? notes.join(" · ") : null };
}

type Section =
  | { status: "ready"; lines: string[]; chips?: string[] }
  | { status: "not-read"; why?: string }
  | { status: "couldnt"; why: string };

function sectionNote(name: string, section: Section): string | null {
  if (section.status === "ready") return null;
  if (section.status === "not-read") return notReadLine(name, section.why);
  return couldntReadLine(name, section.why);
}

export function buildShareSheet(input: {
  mint: string;
  symbol: string | null;
  name: string | null;
  logo?: string | null;
  verdict: SettledVerdict;
  launch: Section;
  insiders: Section;
  readAt: number;
  theme?: ShareTheme;
}): ShareSheetModel {
  const open = input.launch.status !== "ready" || input.insiders.status !== "ready" || !input.verdict.verdict_complete || input.verdict.pending;
  let word = VERDICT_WORD[input.verdict.level];
  if (word === "NO RED FLAGS" && open) word = "PARTLY READ";
  const danger = input.verdict.flags.filter((f) => f.level === "danger").length;
  const careful = input.verdict.flags.filter((f) => f.level === "careful").length;
  const lead = verdictLead(word === "PARTLY READ" ? "partial" : input.verdict.level, danger, careful);
  const notes = [
    ...input.verdict.deeper.map((name) => notReadLine(name, "still reading")),
    ...input.verdict.failures.map((f) => couldntReadLine(f.input, f.reason)),
  ];
  const ticker = input.symbol ? `$${input.symbol.replace(/^\$/, "")}` : shortAddr(input.mint);
  return {
    theme: input.theme ?? "dark",
    frame: shareFrame(word),
    ticker: say(ticker) || shortAddr(input.mint),
    name: input.name ? say(input.name) : "",
    ca: shortAddr(input.mint),
    logo: input.logo && !input.logo.includes("@") ? input.logo : null,
    word,
    lead: lead ? say(lead) : null,
    flags: input.verdict.flags.map((f) => ({ mark: f.mark, text: say(f.text), level: f.level })),
    verdictNotes: notes.map(say),
    launchLines: input.launch.status === "ready" ? input.launch.lines.map(say).filter(Boolean) : [],
    launchChips: input.launch.status === "ready" ? (input.launch.chips ?? []).map(say).filter(Boolean) : [],
    launchNote: input.launch.status === "ready" && input.launch.lines.length === 0 && !(input.launch.chips ?? []).length
      ? say("The launch read finished with no lines to show.")
      : sectionNote("the launch", input.launch),
    insiderLines: input.insiders.status === "ready" ? input.insiders.lines.map(say).filter(Boolean) : [],
    insiderNote: input.insiders.status === "ready" && input.insiders.lines.length === 0 ? say(INSIDERS_NONE) : sectionNote("insiders", input.insiders),
    footer: shareFooter(input.readAt),
    settled: !input.verdict.pending,
  };
}

/** Every string the sheet and the PNG paint, in order. Tests assert this has no @. */
export function shareVisibleText(model: ShareSheetModel): string {
  return [
    model.ticker,
    model.name,
    model.ca,
    model.word,
    model.lead,
    ...model.flags.map((f) => `${f.mark} ${f.text}`),
    ...model.verdictNotes,
    "THE LAUNCH",
    ...model.launchLines,
    ...model.launchChips,
    model.launchNote,
    "INSIDERS STILL IN",
    ...model.insiderLines,
    model.insiderNote,
    model.footer,
  ]
    .filter((s): s is string => !!s && s.trim().length > 0)
    .join("\n");
}

const PAD = 72;
const INNER = SHARE_WIDTH - PAD * 2;

function cols(size: number): number {
  return Math.max(16, Math.floor(INNER / (size * 0.62)));
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Light-paper ink is the card's fourth stop. On the dark sheet that ink disappears, so use the light foil. */
export function shareInk(frame: TradingModel["frame"], theme: ShareTheme): string {
  const [light, , , onLight] = TRADING_FRAME[frame];
  if (theme === "light") return onLight;
  return frame === "partial" ? "#d9d3c6" : light;
}

function svgText(x: number, y: number, body: string, size: number, fill: string, weight = 500, anchor: "start" | "end" = "start") {
  const at = anchor === "end" ? ` text-anchor="end"` : "";
  return `<text x="${x}" y="${y}" fill="${fill}" font-family="Courier New, monospace" font-size="${size}" font-weight="${weight}"${at}>${esc(body)}</text>`;
}

/** Poster SVG. Width is SHARE_WIDTH. Same foil stops as tradingCardSvg. */
export function shareSheetSvg(model: ShareSheetModel, logoHref?: string | null): string {
  const paper = PAPER[model.theme];
  const [a, b, c] = TRADING_FRAME[model.frame];
  const ink = shareInk(model.frame, model.theme);
  const parts: string[] = [];
  let y = PAD + 8;
  const pushLines = (text: string, size: number, fill: string, weight = 500, gap = 10) => {
    for (const line of wrapText(text, cols(size))) {
      y += size;
      parts.push(svgText(PAD + 36, y, line, size, fill, weight));
      y += gap;
    }
  };

  parts.push(`<rect x="28" y="28" width="${SHARE_WIDTH - 56}" height="HEIGHT" rx="36" fill="url(#foil)"/>`);
  parts.push(`<rect x="52" y="52" width="${SHARE_WIDTH - 104}" height="INNERH" rx="24" fill="${paper.bg}"/>`);

  y = 120;
  if (logoHref && !logoHref.includes("@")) {
    parts.push(`<clipPath id="logo"><rect x="${PAD + 28}" y="${y - 64}" width="112" height="112" rx="18"/></clipPath>`);
    parts.push(`<image href="${esc(logoHref)}" x="${PAD + 28}" y="${y - 64}" width="112" height="112" clip-path="url(#logo)" preserveAspectRatio="xMidYMid slice"/>`);
  } else {
    parts.push(`<rect x="${PAD + 28}" y="${y - 64}" width="112" height="112" rx="18" fill="${b}"/>`);
    parts.push(svgText(PAD + 64, y + 8, (model.ticker.replace("$", "").slice(0, 1) || "K").toUpperCase(), 48, paper.bg, 700));
  }
  parts.push(svgText(PAD + 164, y - 8, model.ticker, 84, paper.ink, 700));
  if (model.name) parts.push(svgText(PAD + 164, y + 48, model.name, 40, paper.mute, 500));
  parts.push(svgText(SHARE_WIDTH - PAD - 36, y, model.ca, 40, paper.mute, 500, "end"));
  y = 250;

  parts.push(`<rect x="${PAD + 16}" y="${y}" width="${INNER - 32}" height="VBOX" rx="18" fill="${model.theme === "dark" ? "#0e0e10" : "#efe7d2"}" stroke="${b}" stroke-width="6"/>`);
  const verdictTop = y;
  y += 36;
  pushLines(model.word, 104, ink, 700, 8);
  if (model.lead) pushLines(model.lead, 44, paper.ink, 500, 8);
  for (const f of model.flags) pushLines(`${f.mark} ${f.text}`, 40, f.level === "ok" ? paper.mute : ink, 500, 6);
  for (const n of model.verdictNotes) pushLines(n, 36, paper.mute, 500, 6);
  y += 28;
  const verdictH = y - verdictTop;
  y += 36;

  pushLines("THE LAUNCH", 36, paper.mute, 700, 12);
  if (model.launchNote) pushLines(model.launchNote, 40, paper.ink, 500, 8);
  for (const line of model.launchLines) pushLines(line, 40, paper.ink, 500, 6);
  if (model.launchChips.length) {
    y += 12;
    let x = PAD + 36;
    const chipH = 64;
    for (const chip of model.launchChips) {
      const w = 36 + chip.length * 22;
      if (x + w > SHARE_WIDTH - PAD - 36) {
        x = PAD + 36;
        y += chipH + 12;
      }
      parts.push(`<rect x="${x}" y="${y}" width="${w}" height="${chipH}" rx="32" fill="${paper.rule}"/>`);
      parts.push(svgText(x + 18, y + 42, chip, 32, paper.ink, 600));
      x += w + 12;
    }
    y += chipH + 16;
  }

  y += 20;
  pushLines("INSIDERS STILL IN", 36, paper.mute, 700, 12);
  if (model.insiderNote) pushLines(model.insiderNote, 40, paper.ink, 500, 8);
  for (const line of model.insiderLines) pushLines(line, 40, paper.ink, 500, 8);

  y += 28;
  parts.push(`<line x1="${PAD + 28}" y1="${y}" x2="${SHARE_WIDTH - PAD - 28}" y2="${y}" stroke="${paper.rule}" stroke-width="2"/>`);
  y += 56;
  pushLines(model.footer, 40, paper.mute, 500, 0);
  y += PAD;

  const height = y;
  const innerH = height - 104;
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${SHARE_WIDTH}" height="${height}" viewBox="0 0 ${SHARE_WIDTH} ${height}" role="img">
  <title>${esc(model.ticker)} ${esc(model.word)}</title>
  <defs><linearGradient id="foil" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="0.55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs>
  ${parts.join("\n  ").replace('height="HEIGHT"', `height="${height - 56}"`).replace('height="INNERH"', `height="${innerH}"`).replace('height="VBOX"', `height="${verdictH}"`)}
</svg>`;
  return svg;
}

export function shareSheetHeight(svg: string): number {
  const m = svg.match(/height="(\d+)"/);
  return m ? Number(m[1]) : 1200;
}
