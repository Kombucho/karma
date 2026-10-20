import { NextResponse, type NextRequest } from "next/server";

/**
 * Search and index crawlers never make Karma compute: no coin scans, no live APIs, no card images rendered for them.
 * Googlebot rendering coin pages and the scoring APIs their JavaScript calls was most of the Vercel function CPU.
 * robots.txt says the same, but crawlers take a day to re-read it and some never do; this answers on the next
 * request, before any render or scan.
 *
 * Wallet pages stay open to them: a graded caller's page renders from the saved report (one store read, no scoring)
 * and is what people search for ("is @handle legit"); a wallet with no grade is marked noindex by the page itself.
 *
 * Left alone: link-preview bots (X, Telegram, Discord… must unfurl shared cards), agents acting for a person
 * (ChatGPT-User, Claude-User: the paid gate's free allowance and API pitch handle them), API-key requests, and the
 * card and badge images.
 */
const INDEXERS = /googlebot|google-inspectiontool|storebot-google|bingbot|applebot|gptbot|oai-searchbot|claudebot|claude-searchbot|perplexitybot|bytespider|ccbot|duckduckbot|yandex|baiduspider|amazonbot|meta-externalagent|ahrefsbot|semrushbot|mj12bot|petalbot|dotbot|seznambot|dataforseobot|blexbot/i;
const OPEN_API = /^\/api\/(card|badge|cron)\//;
const OPEN_PAGE = /^\/w\/[^/]+\/?$/;

export function proxy(req: NextRequest) {
  const ua = req.headers.get("user-agent") ?? "";
  if (!INDEXERS.test(ua) || req.headers.get("x-karma-key") || OPEN_API.test(req.nextUrl.pathname) || OPEN_PAGE.test(req.nextUrl.pathname)) return NextResponse.next();
  return new NextResponse("Karma's coin scans are read in a browser. Agents: https://karmawtf.app/credits\n", {
    status: 403,
    headers: { "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex", "cache-control": "private, no-store" },
  });
}

export const config = {
  matcher: ["/w/:path*", "/coin/:path*", "/api/:path*"],
};
