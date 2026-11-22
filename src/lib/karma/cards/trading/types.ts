/**
 * One view model for the trading cards. The page, the SVG share image and the
 * unfurl all read this object. Nothing here is sample data: builders fill it
 * from a scan, a wallet report, or a dev report.
 */

export type CardFrame = "danger" | "careful" | "nrf" | "partial" | "wallet" | "dev";
export type StatTone = "pos" | "neg" | "dim" | "flat";
export type SquareTone = "related" | "insider" | "top" | "rest";

export interface StatModel {
  id: string;
  label: string;
  value: string;
  tone: StatTone;
}

export interface ChipModel {
  id: string;
  text: string;
  quote?: boolean;
  kind?: "related" | "quote";
}

export interface BarModel {
  /** 0–1 height. Null means that launch's peak was not on the report. */
  h: number | null;
  ran: boolean | null;
  label: string;
}

export type ArtModel =
  | {
      kind: "grid";
      squares: SquareTone[];
      legend: Array<{ tone: SquareTone; label: string; id: string }>;
    }
  | { kind: "line"; points: number[] | null; endLabel: string; empty: string }
  | { kind: "bars"; bars: BarModel[]; thresholdLabel: string; left: string; right: string; empty: string | null }
  | { kind: "state"; text: string };

export interface TradingModel {
  kind: "coin" | "wallet" | "dev" | "compact";
  frame: CardFrame;
  stage: string;
  name: string;
  sub: string | null;
  /** Corner slot. A dev card draws `grade` here instead of `cornerValue`. */
  cornerLabel: string;
  cornerValue: string;
  cornerTone: "pos" | "neg" | "flat";
  grade: string | null;
  chain: "solana" | "evm";
  art: ArtModel;
  typeLine: string;
  /** Verdict word, grade phrase, or trader headline. */
  attack: string;
  attackPixel: boolean;
  count: string;
  countLabel: string;
  flavor: string;
  stats: StatModel[];
  factsLabel: string;
  facts: string;
  factsDim: boolean;
  sources: string;
  chips: ChipModel[];
  /** Hidden unless a later change sets it. Organic distribution is not shipped. */
  organic: false;
  footer: string;
  serial: string;
  /** Unix seconds of the read. The card shows this in the reader's local time. */
  readAt: number | null;
  /** Kept for share text. The on-page popover formats readAt locally. */
  when: string;
  loading?: boolean;
}
