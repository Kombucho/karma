import { HOLDERS_SCANNING, holdersScanFailed, INSIDERS_NONE } from "./read-copy";

/** The INSIDERS STILL IN block. Present on every coin read, including while holders are still unscanned. */
export interface InsiderGroup {
  label: string;
  wallets: number;
  pct: number;
  note: string;
}

export interface InsidersSection {
  state: "scanning" | "failed" | "ready";
  line: string | null;
  groups: InsiderGroup[];
}

export function insidersSection(opts: {
  state: "scanning" | "failed" | "ready";
  reason?: string | null;
  groups?: InsiderGroup[];
}): InsidersSection {
  if (opts.state === "scanning") return { state: "scanning", line: HOLDERS_SCANNING, groups: [] };
  if (opts.state === "failed") return { state: "failed", line: holdersScanFailed(opts.reason || "the holder read didn't finish"), groups: [] };
  const groups = opts.groups ?? [];
  return { state: "ready", line: groups.length ? null : INSIDERS_NONE, groups };
}
