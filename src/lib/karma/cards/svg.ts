import type { CardView } from "./model";

/**
 * Self-contained share image, same idea as /api/badge: no external fonts, so it renders in an <img>.
 * Layout follows the on-page card: trading-card panel, outcome tape, count bars, receipts footer.
 */

const ACCENT = { good: "#c6d84a", warn: "#e36a1e" } as const;
const INK = "#efece1";
const MUTED = "#8a8474";
const DIM = "#5c574c";
const GROUND = "#14120e";
const WELL = "#1c1a16";

const TONE_FILL: Record<string, string> = {
  dump: "#d94a32",
  rug: "#e07a20",
  win: "#7dae2f",
  flat: "#3a3832",
  connected: "#d94a32",
  insider: "#e0b03a",
  caller: "#7dae2f",
  bundle: "#e07a20",
  none: "#3a3832",
  unknown: "none",
};

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function wrap(text: string, width: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > width && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 6);
}

export function cardSvg(card: CardView): string {
  const accent = ACCENT[card.accent];
  const W = 1200;
  const H = 680;
  const wide = card.cells.some((c) => c.label);
  const parts: string[] = [];

  parts.push(`<rect width="${W}" height="${H}" fill="${GROUND}"/>`);

  // left trading card
  parts.push(`<rect x="28" y="28" width="300" height="624" fill="${WELL}" stroke="${accent}" stroke-width="4"/>`);
  parts.push(`<text x="48" y="64" fill="${accent}" font-family="Courier New, monospace" font-size="16" letter-spacing="2">${esc(card.tier)}</text>`);
  parts.push(`<text x="48" y="88" fill="${DIM}" font-family="Courier New, monospace" font-size="13" letter-spacing="1">${esc(card.kicker)}</text>`);

  const heroSize = card.hero.length > 8 ? 28 : card.hero.length > 4 ? 36 : 92;
  const heroY = card.hero.length > 4 ? 250 : 300;
  const heroLines = card.hero.length > 18 ? wrap(card.hero, 16) : [card.hero];
  heroLines.forEach((line, i) => {
    parts.push(
      `<text x="178" y="${heroY + i * (heroSize + 8)}" fill="${accent}" font-family="Courier New, monospace" font-size="${heroSize}" font-weight="700" text-anchor="middle">${esc(line)}</text>`,
    );
  });
  parts.push(`<text x="178" y="430" fill="${accent}" font-family="Courier New, monospace" font-size="16" letter-spacing="1" text-anchor="middle">${esc(card.phrase)}</text>`);
  parts.push(`<text x="178" y="470" fill="${INK}" font-family="Courier New, monospace" font-size="22" text-anchor="middle">${esc(card.score)}</text>`);
  parts.push(`<text x="178" y="620" fill="${DIM}" font-family="Courier New, monospace" font-size="12" letter-spacing="2" text-anchor="middle">RECEIPTS, NOT VIBES</text>`);

  // header
  parts.push(`<text x="360" y="62" fill="${INK}" font-family="Courier New, monospace" font-size="28" font-weight="700">${esc(card.name)}</text>`);
  const sub = wrap(card.sub, 70);
  sub.forEach((line, i) => {
    parts.push(`<text x="360" y="${92 + i * 18}" fill="${MUTED}" font-family="Courier New, monospace" font-size="13">${esc(line)}</text>`);
  });
  parts.push(`<text x="1160" y="52" fill="${DIM}" font-family="Courier New, monospace" font-size="12" text-anchor="end" letter-spacing="1">${esc(card.cardLabel)}</text>`);
  parts.push(`<text x="1160" y="70" fill="${DIM}" font-family="Courier New, monospace" font-size="11" text-anchor="end">${esc(card.frame)}</text>`);

  // tape
  const tapeY = 150;
  parts.push(`<text x="360" y="${tapeY}" fill="${MUTED}" font-family="Courier New, monospace" font-size="12" letter-spacing="1">${esc(card.tapeTitle)}</text>`);
  if (card.tapeNote) {
    parts.push(`<text x="1160" y="${tapeY}" fill="${DIM}" font-family="Courier New, monospace" font-size="11" text-anchor="end">${esc(card.tapeNote)}</text>`);
  }

  if (card.emptyTape) {
    wrap(card.emptyTape, 78).forEach((line, i) => {
      parts.push(`<text x="360" y="${tapeY + 36 + i * 18}" fill="${MUTED}" font-family="Courier New, monospace" font-size="13">${esc(line)}</text>`);
    });
  } else if (wide) {
    card.cells.slice(0, 10).forEach((c, i) => {
      const x = 360 + (i % 10) * 80;
      const y = tapeY + 16;
      const fill = TONE_FILL[c.tone] ?? "#3a3832";
      if (fill === "none") parts.push(`<rect x="${x}" y="${y}" width="72" height="36" fill="${GROUND}" stroke="${DIM}" stroke-width="1"/>`);
      else parts.push(`<rect x="${x}" y="${y}" width="72" height="36" fill="${fill}"/>`);
      parts.push(`<text x="${x + 36}" y="${y + 24}" fill="${INK}" font-family="Courier New, monospace" font-size="13" text-anchor="middle">${esc(c.label ?? "")}</text>`);
      parts.push(`<text x="${x + 36}" y="${y + 52}" fill="${DIM}" font-family="Courier New, monospace" font-size="10" text-anchor="middle">${esc(c.caption ?? "")}</text>`);
    });
  } else {
    const size = 16;
    const gap = 4;
    const cols = 36;
    card.cells.slice(0, 72).forEach((c, i) => {
      const x = 360 + (i % cols) * (size + gap);
      const y = tapeY + 14 + Math.floor(i / cols) * (size + gap);
      const fill = TONE_FILL[c.tone] ?? "#3a3832";
      parts.push(`<rect x="${x}" y="${y}" width="${size}" height="${size}" fill="${fill}"/>`);
    });
  }

  // legend
  let lx = 360;
  const legendY = wide || card.emptyTape ? 280 : 150 + 14 + Math.ceil(Math.min(card.cells.length, 72) / 36) * 20 + 28;
  card.legend.forEach((item) => {
    const fill = TONE_FILL[item.tone] ?? "#3a3832";
    if (fill === "none") parts.push(`<rect x="${lx}" y="${legendY}" width="12" height="12" fill="${GROUND}" stroke="${DIM}"/>`);
    else parts.push(`<rect x="${lx}" y="${legendY}" width="12" height="12" fill="${fill}"/>`);
    parts.push(`<text x="${lx + 18}" y="${legendY + 11}" fill="${MUTED}" font-family="Courier New, monospace" font-size="12">${esc(item.label)}</text>`);
    lx += 18 + item.label.length * 8 + 18;
  });

  // bars
  let by = Math.max(legendY + 40, 320);
  for (const bar of card.bars.slice(0, 4)) {
    parts.push(`<text x="360" y="${by}" fill="${INK}" font-family="Courier New, monospace" font-size="13" letter-spacing="1">${esc(bar.label)}</text>`);
    parts.push(`<text x="1160" y="${by}" fill="${INK}" font-family="Courier New, monospace" font-size="13" text-anchor="end">${esc(bar.countLabel)}</text>`);
    const trackY = by + 10;
    parts.push(`<rect x="360" y="${trackY}" width="800" height="10" fill="#2a2823"/>`);
    const fillW = Math.max(0, Math.min(800, Math.round(bar.fill * 800)));
    if (fillW) parts.push(`<rect x="360" y="${trackY}" width="${fillW}" height="10" fill="${accent}"/>`);
    if (bar.tick != null) {
      const tx = 360 + Math.round(Math.max(0, Math.min(1, bar.tick)) * 800);
      parts.push(`<rect x="${tx}" y="${trackY - 4}" width="2" height="18" fill="#ffffff"/>`);
    }
    if (bar.tickLabel) parts.push(`<text x="360" y="${trackY + 28}" fill="${DIM}" font-family="Courier New, monospace" font-size="11">${esc(bar.tickLabel)}</text>`);
    if (bar.note) parts.push(`<text x="360" y="${trackY + (bar.tickLabel ? 44 : 28)}" fill="${DIM}" font-family="Courier New, monospace" font-size="11">${esc(bar.note)}</text>`);
    by += bar.note && bar.tickLabel ? 78 : 58;
  }

  // quote + lines
  const quoteY = Math.min(by + 10, 560);
  wrap(card.quote, 90).slice(0, 2).forEach((line, i) => {
    parts.push(`<text x="360" y="${quoteY + i * 18}" fill="${MUTED}" font-family="Courier New, monospace" font-size="13">${esc(line)}</text>`);
  });
  card.lines.slice(0, 3).forEach((line, i) => {
    parts.push(`<text x="360" y="${quoteY + 40 + i * 16}" fill="${DIM}" font-family="Courier New, monospace" font-size="11">${esc(line)}</text>`);
  });

  parts.push(`<text x="360" y="656" fill="${DIM}" font-family="Courier New, monospace" font-size="11">KARMA · KARMAWTF.VERCEL.APP</text>`);
  parts.push(`<text x="1160" y="656" fill="${DIM}" font-family="Courier New, monospace" font-size="11" text-anchor="end">RECEIPTS, NOT VIBES</text>`);

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img">
  <title>${esc(card.name)} — ${esc(card.cardLabel)}</title>
  ${parts.join("\n  ")}
</svg>`;
}

export function emptyCardSvg(kind: CardView["kind"], title: string, note: string): string {
  const card: CardView = {
    kind,
    accent: "warn",
    tier: "NO RECORD",
    kicker: kind === "caller" ? "KARMA" : kind === "dev" ? "DEV KARMA" : "COIN CHECK",
    hero: "—",
    phrase: "NOTHING TO GRADE",
    score: "",
    name: title,
    sub: "",
    cardLabel: kind === "caller" ? "CALLER CARD" : kind === "dev" ? "DEV CARD" : "COIN CARD",
    frame: kind === "coin" ? "FLAGS = SIGNALS, NOT A RUG CALL" : kind === "dev" ? "HISTORY = SIGNAL, NOT AN ACCUSATION" : "GRADE = SIGNAL, NOT A VERDICT",
    tapeTitle: "",
    tapeNote: "",
    cells: [],
    emptyTape: note,
    legend: [],
    bars: [],
    lines: [],
    quote: note,
  };
  return cardSvg(card);
}

export const svgHeaders = {
  "content-type": "image/svg+xml; charset=utf-8",
  "cache-control": "public, max-age=300, s-maxage=300, stale-while-revalidate=600",
};
