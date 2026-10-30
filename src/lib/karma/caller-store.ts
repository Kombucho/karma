import { db } from "./db";
import type { CallerReport } from "./callouts";

/**
 * Every wallet anyone looks up gets its callouts scored live, and the report is kept here: each visit grows
 * the corpus instead of being thrown away. Rows live in wallet_facts under `callrep:<wallet>` (no expiry), so
 * no migration was needed; `npm run pull-live` folds them into validation/ for the boards.
 *
 * Defensive like the rest of db.ts: unconfigured or erroring → null / no-op, never a broken page.
 */
const KEY = (wallet: string) => `callrep:${wallet}`;
/**
 * A report built from pump.fun's Developer API (callouts or positions read live, `scan.pump_live`) is kept here for
 * 24 hours at most: the API terms (8.7) allow a cache, never a store. `callrep:` rows written before the key
 * (30 Oct 2026) stay as they were, and are never rewritten from API data. Pages and the board read the 24h row first;
 * pull-live and the scripts read only `callrep:`, so API data never reaches validation/ or git.
 */
const LIVE_KEY = (wallet: string) => `callrep24:${wallet}`;
export const PUMP_CACHE_S = 24 * 3600;
const unexpired = (exp: string | null | undefined) => !exp || new Date(exp).getTime() > Date.now();

export async function getStoredCallerReport(wallet: string): Promise<CallerReport | null> {
  const c = db();
  if (!c) return null;
  try {
    const { data, error } = await c.from("wallet_facts").select("key, v, exp").in("key", [LIVE_KEY(wallet), KEY(wallet)]);
    if (error || !data) return null;
    const live = data.find((r) => r.key === LIVE_KEY(wallet) && unexpired(r.exp));
    const kept = data.find((r) => r.key === KEY(wallet));
    return ((live ?? kept)?.v as CallerReport | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function putStoredCallerReport(report: CallerReport): Promise<boolean> {
  const c = db();
  if (!c) return false;
  try {
    const now = new Date();
    // Rows past their 24 hours go on every write, so expired API data never sits in the table (a cron backs this up).
    for (const prefix of ["callrep24:%", "wsetup:%"]) await c.from("wallet_facts").delete().like("key", prefix).lt("exp", now.toISOString()).then(() => null, () => null);
    if ((report.scan as { pump_live?: number } | undefined)?.pump_live) {
      const { error } = await c.from("wallet_facts").upsert(
        { key: LIVE_KEY(report.wallet), v: report, exp: new Date(now.getTime() + PUMP_CACHE_S * 1000).toISOString(), updated_at: now.toISOString() },
        { onConflict: "key" },
      );
      return !error;
    }
    // Nothing read from pump.fun but maybe the profile: a lasting row keeps the identity it already had.
    let v = report;
    if ((report.identity as { source?: string } | undefined)?.source === "pump") {
      const { data } = await c.from("wallet_facts").select("v").eq("key", KEY(report.wallet)).maybeSingle();
      const prior = (data?.v as CallerReport | undefined)?.identity;
      v = { ...report, identity: prior && (prior as { source?: string }).source !== "pump" ? prior : undefined };
    }
    const { error } = await c
      .from("wallet_facts")
      .upsert({ key: KEY(report.wallet), v, exp: null, updated_at: now.toISOString() }, { onConflict: "key" });
    return !error;
  } catch {
    return false;
  }
}

/** Deletes pump.fun rows past their time (callrep24:, wsetup:, coincalls24:). For the daily cron. */
export async function trimExpiredPumpRows(): Promise<number> {
  const c = db();
  if (!c) return 0;
  let n = 0;
  for (const prefix of ["callrep24:%", "wsetup:%", "coincalls24:%"]) {
    const { count } = await c.from("wallet_facts").delete({ count: "exact" }).like("key", prefix).lt("exp", new Date().toISOString()).then((r) => r, () => ({ count: 0 }));
    n += count ?? 0;
  }
  return n;
}

/** Every stored report, oldest-updated first, paged. For the pull script. */
export async function listStoredCallerReports(): Promise<CallerReport[]> {
  const c = db();
  if (!c) return [];
  const out: CallerReport[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await c
      .from("wallet_facts")
      .select("v")
      .like("key", "callrep:%")
      .order("key")
      .range(from, from + 499);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []).map((r) => r.v as CallerReport));
    if (!data || data.length < 500) break;
  }
  return out;
}

/**
 * Just what a board row needs from every stored report (no token receipts), so merging the whole live
 * corpus into the board is one light query. Null when the store is unconfigured or erroring.
 */
export async function listStoredBoardReports(): Promise<Array<{ wallet: string; handle: string | null; computed_at: number; trust: unknown; score: unknown }> | null> {
  const c = db();
  if (!c) return null;
  try {
    const out: Array<{ wallet: string; handle: string | null; computed_at: number; trust: unknown; score: unknown }> = [];
    for (const prefix of ["callrep:%", "callrep24:%"]) for (let from = 0; ; from += 1000) {
      const { data, error } = await c
        .from("wallet_facts")
        .select("exp, wallet:v->>wallet, handle:v->>handle, computed_at:v->computed_at, trust:v->trust, dumps:v->score->dumps, rugs:v->score->rugs, wins:v->score->wins, verdict:v->score->>verdict, kind:v->>kind")
        .like("key", prefix)
        .order("key")
        .range(from, from + 999);
      if (error) return null;
      for (const r of (data ?? []) as Array<Record<string, unknown>>) {
        // The board ranks callers; wallets graded on their own buys (apes) live on their cards only.
        if (r.kind === "apes" || !unexpired(r.exp as string | null)) continue;
        out.push({
          wallet: r.wallet as string,
          handle: (r.handle as string | null) ?? null,
          computed_at: Number(r.computed_at),
          trust: r.trust ?? undefined,
          score: { dumps: r.dumps, rugs: r.rugs, wins: r.wins, verdict: r.verdict },
        });
      }
      if (!data || data.length < 1000) break;
    }
    // A wallet with a live (24h) row and a lasting one: the newer read wins.
    const byWallet = new Map<string, (typeof out)[number]>();
    for (const r of out) if ((byWallet.get(r.wallet)?.computed_at ?? -1) < r.computed_at) byWallet.set(r.wallet, r);
    return [...byWallet.values()];
  } catch {
    return null;
  }
}

/** The board projection for just these wallets (one query), keyed by wallet. Empty when unconfigured or erroring. */
export async function getStoredBoardReportsFor(wallets: string[]): Promise<Map<string, { wallet: string; handle: string | null; computed_at: number; trust: unknown; score: unknown }>> {
  const out = new Map<string, { wallet: string; handle: string | null; computed_at: number; trust: unknown; score: unknown }>();
  const c = db();
  if (!c || !wallets.length) return out;
  try {
    const { data, error } = await c
      .from("wallet_facts")
      .select("exp, wallet:v->>wallet, handle:v->>handle, computed_at:v->computed_at, trust:v->trust, dumps:v->score->dumps, rugs:v->score->rugs, wins:v->score->wins, verdict:v->score->>verdict, kind:v->>kind")
      .in("key", wallets.flatMap((w) => [`callrep:${w}`, LIVE_KEY(w)]));
    if (error) return out;
    for (const r of (data ?? []) as Array<Record<string, unknown>>) {
      if (!unexpired(r.exp as string | null) || (out.get(r.wallet as string)?.computed_at ?? -1) >= Number(r.computed_at)) continue;
      out.set(r.wallet as string, {
        wallet: r.wallet as string,
        handle: (r.handle as string | null) ?? null,
        computed_at: Number(r.computed_at),
        trust: r.trust ?? undefined,
        score: { dumps: r.dumps, rugs: r.rugs, wins: r.wins, verdict: r.verdict },
      });
    }
  } catch {
    // board falls back to the committed corpus
  }
  return out;
}
