import { createElement, type ReactElement } from "react";
import type { TradingModel } from "./types";

const FRAME: Record<TradingModel["frame"], string> = {
  danger: "#e5322d",
  careful: "#f59e0b",
  nrf: "#22c55e",
  partial: "#8a8478",
  wallet: "#9945ff",
  dev: "#8b93a7",
};

/** Unfurl bitmap. Same words as the card, no popover, no handle. */
export function tradingOg(model: TradingModel): ReactElement {
  const row = { display: "flex" } as const;
  return createElement(
    "div",
    { style: { ...row, width: "100%", height: "100%", background: "#100f0c", alignItems: "center", justifyContent: "center", fontFamily: "monospace" } },
    createElement(
      "div",
      { style: { ...row, width: 440, height: 600, borderRadius: 22, background: FRAME[model.frame], padding: 12 } },
      createElement(
        "div",
        { style: { ...row, flexDirection: "column", flex: 1, background: "#f6f0df", color: "#1b1a17", borderRadius: 14, padding: 22 } },
        createElement("div", { style: { ...row, fontSize: 14, color: "#6f6a5e" } }, model.stage),
        createElement(
          "div",
          { style: { ...row, justifyContent: "space-between", marginTop: 8 } },
          createElement("div", { style: { ...row, fontSize: 32, fontWeight: 700 } }, model.name),
          createElement("div", { style: { ...row, fontSize: 18 } }, model.grade ?? model.cornerValue),
        ),
        createElement("div", { style: { ...row, marginTop: 28, fontSize: 28, fontWeight: 700, color: FRAME[model.frame] } }, model.attack),
        createElement("div", { style: { ...row, marginTop: 8, fontSize: 16, color: "#6f6a5e" } }, `${model.count} ${model.countLabel}`),
        createElement("div", { style: { ...row, marginTop: 16, fontSize: 16, lineHeight: 1.35 } }, model.flavor.slice(0, 180)),
        createElement("div", { style: { ...row, marginTop: "auto", fontSize: 14, color: "#6f6a5e" } }, model.footer),
      ),
    ),
  );
}
