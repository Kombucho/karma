import { createElement, type ReactElement } from "react";
import { wrapText } from "@/lib/karma/cards/layout";
import { SHARE_WIDTH, shareInk, type ShareSheetModel } from "@/lib/karma/cards/trading/share";
import { TRADING_FRAME } from "@/lib/karma/cards/trading/svg";

const PAPER = {
  dark: { bg: "#151417", ink: "#f3f1ea", mute: "#8f8c95" },
  light: { bg: "#f6f0df", ink: "#1b1a17", mute: "#6f6a5e" },
} as const;

const TEXT_W = 1680;

function chunks(text: string, size: number): string[] {
  return wrapText(text, Math.max(18, Math.floor(TEXT_W / (size * 0.62))));
}

/** Height of the PNG, from the same wrapping the image paints, so lines cannot pile up. */
export function sharePngHeight(model: ShareSheetModel): number {
  let h = 280;
  const add = (text: string, size: number) => {
    h += chunks(text, size).length * (size + 16);
  };
  add(model.word, 96);
  if (model.lead) add(model.lead, 42);
  for (const f of model.flags) add(`${f.mark} ${f.text}`, 40);
  for (const n of model.verdictNotes) add(n, 36);
  add("THE LAUNCH", 36);
  if (model.launchNote) add(model.launchNote, 40);
  for (const line of model.launchLines) add(`· ${line}`, 40);
  if (model.launchChips.length) h += 96 * Math.ceil(model.launchChips.length / 3);
  add("INSIDERS STILL IN", 36);
  if (model.insiderNote) add(model.insiderNote, 40);
  for (const line of model.insiderLines) add(line, 40);
  add(model.footer, 40);
  return h + 120;
}

/**
 * PNG of the share sheet. Same words and foil colour as the trading card.
 * Every box is display:flex, which is what next/og requires. Each row is one
 * pre-wrapped line so a long sentence cannot paint over the next one.
 */
export function shareSheetImage(model: ShareSheetModel, logo?: string | null): ReactElement {
  const paper = PAPER[model.theme];
  const [, foil] = TRADING_FRAME[model.frame];
  const ink = shareInk(model.frame, model.theme);
  const row = { display: "flex" } as const;
  const line = (text: string, size: number, color: string, weight = 500) =>
    chunks(text, size).map((bit, i) =>
      createElement(
        "div",
        { key: `${size}-${i}-${bit.slice(0, 12)}`, style: { ...row, fontSize: size, color, fontWeight: weight, lineHeight: 1, height: size + 8, marginTop: 8, whiteSpace: "nowrap" } },
        bit,
      ),
    );

  const chips = model.launchChips.length
    ? createElement(
        "div",
        { style: { ...row, flexWrap: "wrap", marginTop: 16 } },
        ...model.launchChips.map((chip) =>
          createElement(
            "div",
            { key: chip, style: { ...row, fontSize: 32, color: paper.ink, background: model.theme === "dark" ? "#ffffff18" : "#1b1a1714", borderRadius: 999, padding: "10px 18px", marginRight: 12, marginBottom: 12 } },
            chip,
          ),
        ),
      )
    : null;

  return createElement(
    "div",
    { style: { ...row, width: "100%", height: "100%", background: foil, padding: 28, fontFamily: "monospace" } },
    createElement(
      "div",
      { style: { ...row, flexDirection: "column", width: SHARE_WIDTH - 56, background: paper.bg, color: paper.ink, borderRadius: 24, padding: 56, fontFamily: "KarmaMono" } },
      createElement(
        "div",
        { style: { ...row, alignItems: "center" } },
        logo
          ? createElement("img", { src: logo, width: 112, height: 112, alt: "", style: { borderRadius: 18, objectFit: "cover", marginRight: 24 } })
          : createElement("div", { style: { ...row, width: 112, height: 112, borderRadius: 18, background: foil, color: paper.bg, fontSize: 48, fontWeight: 700, alignItems: "center", justifyContent: "center", marginRight: 24 } }, (model.ticker.replace("$", "").slice(0, 1) || "K").toUpperCase()),
        createElement(
          "div",
          { style: { ...row, flexDirection: "column", flex: 1 } },
          createElement("div", { style: { ...row, fontSize: 84, fontWeight: 700 } }, model.ticker),
          model.name ? createElement("div", { style: { ...row, fontSize: 40, color: paper.mute, marginTop: 8 } }, model.name) : null,
        ),
        createElement("div", { style: { ...row, fontSize: 40, color: paper.mute } }, model.ca),
      ),
      createElement(
        "div",
        { style: { ...row, flexDirection: "column", marginTop: 36, padding: 28, borderRadius: 18, border: `6px solid ${foil}`, background: model.theme === "dark" ? "#0e0e10" : "#efe7d2" } },
        line(model.word, 96, ink, 700),
        model.lead ? line(model.lead, 42, paper.ink) : null,
        ...model.flags.map((f) => line(`${f.mark} ${f.text}`, 40, f.level === "ok" ? paper.mute : ink)),
        ...model.verdictNotes.map((n) => line(n, 36, paper.mute)),
      ),
      line("THE LAUNCH", 36, paper.mute, 700),
      model.launchNote ? line(model.launchNote, 40, paper.ink) : null,
      ...model.launchLines.map((text) => line(`· ${text}`, 40, paper.ink)),
      chips,
      line("INSIDERS STILL IN", 36, paper.mute, 700),
      model.insiderNote ? line(model.insiderNote, 40, paper.ink) : null,
      ...model.insiderLines.map((text) => line(text, 40, paper.ink)),
      createElement("div", { style: { ...row, marginTop: 28, paddingTop: 20, borderTop: `2px solid ${paper.mute}`, fontSize: 40, color: paper.mute } }, model.footer),
    ),
  );
}
