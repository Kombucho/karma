import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** The 401 for a cron call without the right CRON_SECRET, or null. No secret configured means nobody gets in. */
export function cronRefused(req: Request): Response | null {
  const secret = process.env.CRON_SECRET;
  const got = req.headers.get("authorization") ?? "";
  if (secret && timingSafeEqual(digest(got), digest(`Bearer ${secret}`))) return null;
  return Response.json({ error: "unauthorized" }, { status: 401 });
}
