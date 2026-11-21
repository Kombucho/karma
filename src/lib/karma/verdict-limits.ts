/**
 * Per-input budgets for the coin-page verdict. Change these numbers to move the deadlines.
 *
 * Measured 21 Nov 2026 against https://karmawtf.app (Cache-Control: no-cache), durations only:
 *   Launch, cold successes, n=8: 3.4s, 3.9s, 4.0s, 9.3s, 12.7s, 15.9s, 17.9s, 19.9s. p50 9.3s, p95 19.9s.
 *   Launch, cached retry of a finished read: 0.11s–0.50s.
 *   Holders, stored-scan successes, n=5: 3.5s, 3.6s, 3.8s, 3.9s, 4.2s. p50 3.8s, p95 4.2s.
 *   Holders, no stored scan: about 1–2.6s, available false.
 *   Callers (latest buyers), successes n=3: 3.3s, 9.7s, 26.6s. One failure at 35s.
 *   Dev record, one fresh payer: 1.2s, repeat 0.6s.
 *
 * Each budget sits above that input's measured p95. The dev read starts only after the launch names
 * a wallet, so the slowest settle is launch + dev (35s + 20s) and still lands inside about 60s.
 * A coin's holder scan itself often takes a minute; this budget is the stored holder read, not that scan.
 */
export const VERDICT_LIMITS_MS = {
  dev: 20_000,
  launch: 35_000,
  callers: 40_000,
  holders: 15_000,
} as const;

/**
 * After the settle budget the read keeps going. A cold holder scan is often a minute and can take
 * two or three (the page already says so). Three minutes is long enough for that walk and a slow
 * launch, and short enough that a dead read becomes a real failure instead of spinning.
 */
export const VERDICT_HARD_CAP_MS = 3 * 60_000;

/** Keyless PublicNode keeps about two days of ledger (solana.ts). Older than this, a missing block is the cheap-read limit, not a hang. */
export const LAUNCH_CHEAP_MAX_AGE_S = 2 * 86_400;

export const VERDICT_INPUTS = ["dev", "launch", "callers", "holders"] as const;
export type VerdictInput = (typeof VERDICT_INPUTS)[number];
