import { db } from "@/lib/karma/db";

/**
 * First-party analytics sink (see site_events in db/schema.sql): pageviews and the coin scan funnel. Vercel's custom
 * events are Pro-only and its Hobby data is gone after ~30 days. Fire-and-forget from navigator.sendBeacon; always 204.
 */
const KINDS = new Set(["view", "scan_wait", "scan_done", "scan_abandon", "scan_cached"]);
const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse/i;
const cut = (v: unknown, n: number) => (typeof v === "string" && v ? v.slice(0, n) : null);

export async function POST(req: Request) {
  const ua = req.headers.get("user-agent") ?? "";
  const c = db();
  if (!c || BOT.test(ua)) return new Response(null, { status: 204 });
  try {
    const raw = await req.text();
    if (raw.length > 2000) return new Response(null, { status: 204 });
    const b = JSON.parse(raw) as Record<string, unknown>;
    if (typeof b.kind !== "string" || !KINDS.has(b.kind)) return new Response(null, { status: 204 });
    const secs = typeof b.secs === "number" && Number.isFinite(b.secs) ? Math.min(Math.max(b.secs, 0), 3600) : null;
    const data = b.data && typeof b.data === "object" ? Object.fromEntries(Object.entries(b.data).filter(([, v]) => ["string", "number", "boolean"].includes(typeof v)).slice(0, 8).map(([k, v]) => [k.slice(0, 32), typeof v === "string" ? v.slice(0, 64) : v])) : null;
    await c.from("site_events").insert({
      kind: b.kind,
      path: cut(b.path, 200),
      ref: cut(b.ref, 100),
      country: cut(req.headers.get("x-vercel-ip-country"), 4),
      device: /mobile|android|iphone|ipad/i.test(ua) ? "mobile" : "desktop",
      vid: cut(b.vid, 24),
      secs,
      data,
    });
  } catch {
    // analytics never fails a page
  }
  return new Response(null, { status: 204 });
}
