import type { Grade } from "@/lib/karma/types";

/** One person off pump.fun's top PnL boards, graded by Karma. Contract for seed/trenches.json. */
export interface Trencher {
  wallet: string;
  /** X handle when linked, else pump.fun username, else null. */
  handle: string | null;
  /** pump.fun profile image; the UI falls back to unavatar.io/x/<handle>, then the frog. */
  avatar_url: string | null;
  /** Best PnL across the boards, USD. */
  pnl_usd: number;
  /** e.g. ["daily/realized#3", "monthly/combined#1"]. */
  boards: string[];
  grade: Grade | null;
  karma: number | null;
  /** What the grade is based on: their calls, or their own buys. */
  kind: "caller" | "trader" | null;
  /** Trading style key from the behaviour fingerprint ("bot/scalper", "sniper", …). */
  style: string | null;
  /** Trading platform label when known ("Fomo", "unnamed (FLASH…)"). */
  platform: string | null;
  followers: number | null;
}

export interface TrenchesSnapshot {
  generated_at: string;
  people: Trencher[];
}
