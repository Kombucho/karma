import type { TradingModel } from "./types";
import { readStamp, serialOf, shortAddr, usdShort } from "./voice";

/** The fast read CoinIntel already computed. No engine imports, so the client can call it. */
export function tradingCompactFromIntel(input: {
  mint: string;
  symbol: string | null;
  level: "danger" | "careful" | "ok" | "partial" | "reading" | "unknown";
  onRecord: number;
  chain?: "solana" | "evm";
  mcap?: number | null;
  nowMs?: number;
}): TradingModel {
  const word =
    input.level === "danger" ? "DANGER" : input.level === "careful" ? "CAREFUL" : input.level === "ok" ? "NO RED FLAGS" : input.level === "partial" ? "PARTLY READ" : input.level === "reading" ? "READING" : "NO RECORD";
  const frame: TradingModel["frame"] =
    input.level === "danger" ? "danger" : input.level === "careful" ? "careful" : input.level === "ok" ? "nrf" : "partial";
  const now = input.nowMs ?? Date.now();
  const mcap = usdShort(input.mcap ?? null);
  return {
    kind: "compact",
    frame,
    stage: "Coin",
    name: input.symbol ? `$${input.symbol.replace(/^\$/, "")}` : shortAddr(input.mint),
    sub: null,
    cornerLabel: "MC",
    cornerValue: mcap ?? "not checked",
    cornerTone: "flat",
    grade: null,
    chain: input.chain ?? "solana",
    art: { kind: "state", text: "" },
    typeLine: "",
    attack: word,
    attackPixel: true,
    count: input.level === "reading" ? "…" : String(input.onRecord),
    countLabel: input.level === "reading" ? "STILL READING" : "ON RECORD",
    flavor: "",
    stats: [],
    factsLabel: "",
    facts: "",
    factsDim: false,
    sources: "",
    chips: [],
    organic: false,
    footer: readStamp(Math.floor(now / 1000)),
    serial: serialOf(input.mint),
    when: `This compact card was rendered at ${readStamp(Math.floor(now / 1000))}. It uses the fast read, which is computed on the page, not a stored holder scan.`,
  };
}
