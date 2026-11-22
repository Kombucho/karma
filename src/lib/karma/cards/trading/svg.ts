import type { TradingModel } from "./types";

/**
 * Share image for a trading card. 272×396, no popovers, no handles.
 * Courier only, so an <img> can paint it without fetching a font.
 */

/** Foil stops shared with the share poster so a coin read does not grow a second palette. */
export const TRADING_FRAME: Record<TradingModel["frame"], [string, string, string, string]> = {
  danger: ["#ff9a8a", "#e5322d", "#7d0f1c", "#ff6b63"],
  careful: ["#ffe08a", "#f59e0b", "#a8550a", "#b45309"],
  nrf: ["#8cf5b9", "#22c55e", "#0d6b42", "#15803d"],
  partial: ["#d9d3c6", "#8a8478", "#4a463e", "#4a463e"],
  wallet: ["#d9c2ff", "#9945ff", "#14b88a", "#7a2ee6"],
  dev: ["#f4f6fa", "#a3abbc", "#4b5468", "#4b5468"],
};

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function text(x: number, y: number, body: string, size: number, fill: string, anchor: "start" | "middle" | "end" = "start", weight = 500) {
  return `<text x="${x}" y="${y}" fill="${fill}" font-family="Courier New, monospace" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}">${esc(body).slice(0, 80)}</text>`;
}

export function tradingCardSvg(model: TradingModel): string {
  const [a, b, c, ink] = TRADING_FRAME[model.frame];
  const W = 272;
  const H = model.kind === "compact" ? 132 : 396;
  const parts: string[] = [];
  parts.push(`<rect width="${W}" height="${H}" rx="14" fill="url(#foil)"/>`);
  parts.push(`<rect x="7" y="7" width="${W - 14}" height="${H - 14}" rx="8" fill="#f6f0df"/>`);
  parts.push(text(18, 28, model.stage.toUpperCase(), 8, "#6f6a5e"));
  parts.push(text(18, 48, model.name, 16, "#1b1a17", "start", 700));
  parts.push(text(W - 18, 48, `${model.cornerLabel} ${model.grade ?? model.cornerValue}`, 11, ink, "end", 700));
  let y = 78;
  if (model.kind !== "compact") {
    if (model.art.kind === "grid") {
      const tones = model.art.squares;
      tones.forEach((tone, i) => {
        const col = i % 10;
        const row = Math.floor(i / 10);
        const fill = tone === "related" ? b : tone === "insider" ? a : tone === "top" ? "#1b1a17" : "#1b1a1722";
        parts.push(`<rect x="${150 + col * 8}" y="${y + row * 8}" width="7" height="7" rx="1" fill="${fill}"/>`);
      });
    } else if (model.art.kind === "bars" && model.art.bars.length) {
      model.art.bars.forEach((bar, i) => {
        const h = Math.round((bar.h ?? 0.08) * 70);
        parts.push(`<rect x="${18 + i * 12}" y="${y + 80 - h}" width="8" height="${h}" fill="${bar.ran ? "#1b1a17" : "#1b1a1744"}"/>`);
      });
    } else {
      const line = model.art.kind === "state" ? model.art.text : model.art.kind === "line" ? model.art.empty : model.art.empty ?? "";
      parts.push(text(18, y + 40, line, 11, "#6f6a5e"));
    }
    y = 176;
    parts.push(text(136, y, model.typeLine, 8, "#6f6a5e", "middle"));
    y += 28;
  }
  parts.push(text(18, y, model.attack, 13, ink, "start", 700));
  parts.push(text(W - 18, y, model.count, 13, "#1b1a17", "end", 700));
  parts.push(text(W - 18, y + 12, model.countLabel, 7, "#6f6a5e", "end"));
  if (model.kind !== "compact" && model.flavor) {
    const words = model.flavor.split(" ");
    let line = "";
    let ly = y + 28;
    for (const w of words) {
      if ((line + " " + w).length > 38) {
        parts.push(text(18, ly, line, 10, "#6f6a5e"));
        ly += 13;
        line = w;
      } else line = line ? `${line} ${w}` : w;
    }
    if (line) parts.push(text(18, ly, line, 10, "#6f6a5e"));
    y = ly + 18;
    model.stats.forEach((s, i) => {
      const x = 18 + i * 82;
      parts.push(text(x, y, s.label.toUpperCase(), 7, "#6f6a5e"));
      parts.push(text(x, y + 14, s.value, 12, "#1b1a17", "start", 700));
    });
    y += 32;
    if (model.facts) parts.push(text(18, y, `${model.factsLabel} ${model.facts}`.slice(0, 48), 8, "#1b1a17"));
  }
  parts.push(text(18, H - 18, model.footer, 8, "#6f6a5e"));
  parts.push(text(W - 18, H - 18, model.serial, 8, "#6f6a5e", "end"));
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs><linearGradient id="foil" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="0.55" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient></defs>
  ${parts.join("\n  ")}
</svg>`;
}

export const tradingSvgHeaders = {
  "content-type": "image/svg+xml; charset=utf-8",
  "cache-control": "public, max-age=300",
  "x-content-type-options": "nosniff",
};
