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

export async function getStoredCallerReport(wallet: string): Promise<CallerReport | null> {
  const c = db();
  if (!c) return null;
  try {
    const { data, error } = await c.from("wallet_facts").select("v").eq("key", KEY(wallet)).maybeSingle();
    if (error || !data) return null;
    return data.v as CallerReport;
  } catch {
    return null;
  }
}

export async function putStoredCallerReport(report: CallerReport): Promise<boolean> {
  const c = db();
  if (!c) return false;
  try {
    const { error } = await c
      .from("wallet_facts")
      .upsert({ key: KEY(report.wallet), v: report, exp: null, updated_at: new Date().toISOString() }, { onConflict: "key" });
    return !error;
  } catch {
    return false;
  }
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
