import { BASE58_ADDRESS, EVM_ADDRESS } from "@/lib/karma/data";
import { db } from "@/lib/karma/db";
import { allow, tooMany } from "@/lib/karma/throttle";
import { VERDICT_INPUTS, type VerdictInput } from "@/lib/karma/verdict-limits";

/**
 * A coin's verdict over time: every finished read of the coin page's top verdict (DANGER / CAREFUL / NO RED FLAGS) and
 * its reasons, kept in wallet_facts `vlog:<mint>`. A verdict changes after launch (new callers, wallets with bad records
 * buying in); this is what lets the page say what changed and when.
 *   GET  → { history: [{ t, level, flags }] }, oldest first
 *   POST { level, flags: [{ level, text }] } → appended when it differs from the last entry
 */
export const dynamic = "force-dynamic";

const LEVELS = new Set(["danger", "careful", "ok", "partial", "unknown"]);
const MAX = 60;
type Entry = { t: number; level: string; flags: Array<{ level: string; text: string }>; verdict_complete?: boolean; missing?: VerdictInput[] };
const key = (mint: string) => `vlog:${mint}`;
const valid = (mint: string) => BASE58_ADDRESS.test(mint) || EVM_ADDRESS.test(mint);

async function read(mint: string): Promise<Entry[]> {
  const { data } = (await db()?.from("wallet_facts").select("v").eq("key", key(mint)).maybeSingle()) ?? { data: null };
  return ((data?.v as { history?: Entry[] } | null)?.history ?? []) as Entry[];
}

export async function GET(_req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!valid(mint)) return Response.json({ error: "not a coin address" }, { status: 400 });
  const history = await read(mint).catch(() => [] as Entry[]);
  const last = history[history.length - 1];
  return Response.json({
    history,
    verdict_complete: last?.verdict_complete ?? false,
    missing: last?.missing ?? [],
  });
}

export async function POST(req: Request, { params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  if (!valid(mint)) return Response.json({ error: "not a coin address" }, { status: 400 });
  if (!allow("verdicts", req, 20, 120)) return tooMany();
  const body = (await req.json().catch(() => null)) as {
    level?: string;
    flags?: Array<{ level?: string; text?: string }>;
    verdict_complete?: boolean;
    missing?: unknown;
  } | null;
  if (!body?.level || !LEVELS.has(body.level) || !Array.isArray(body.flags)) return Response.json({ error: "bad request" }, { status: 400 });
  const missing = Array.isArray(body.missing) ? body.missing.filter((n): n is VerdictInput => typeof n === "string" && (VERDICT_INPUTS as readonly string[]).includes(n)) : [];
  const verdict_complete = body.verdict_complete === true && missing.length === 0;
  const flags = body.flags
    .slice(0, 10)
    .filter((f) => typeof f.text === "string" && ["danger", "careful", "ok"].includes(String(f.level)))
    .map((f) => ({ level: String(f.level), text: String(f.text).slice(0, 240) }));
  const c = db();
  if (!c) return Response.json({ ok: false });
  const history = await read(mint).catch(() => [] as Entry[]);
  const last = history[history.length - 1];
  const same = last && last.level === body.level && last.verdict_complete === verdict_complete && JSON.stringify(last.missing ?? []) === JSON.stringify(missing) && JSON.stringify(last.flags.map((f) => f.text).sort()) === JSON.stringify(flags.map((f) => f.text).sort());
  if (!same) {
    history.push({ t: Math.floor(Date.now() / 1000), level: body.level, flags, verdict_complete, missing });
    await c.from("wallet_facts").upsert({ key: key(mint), v: { history: history.slice(-MAX) }, exp: null, updated_at: new Date().toISOString() }, { onConflict: "key" });
  }
  const kept = history.slice(-MAX);
  const latest = kept[kept.length - 1];
  return Response.json({ history: kept, verdict_complete: latest?.verdict_complete ?? false, missing: latest?.missing ?? [] });
}
