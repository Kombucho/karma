import { NextResponse, type NextRequest } from "next/server";

/**
 * Search and index crawlers get no wallet pages, coin pages or live APIs: Googlebot rendering those (and the scoring
 * APIs their JavaScript calls) was most of the Vercel function CPU. robots.txt says the same, but crawlers take a day
 * to re-read it and some never do; this answers on the next request, before any render or scan.
 *
 * Left alone: link-preview bots (X, Telegram, Discord… must unfurl shared cards), agents acting for a person
 * (ChatGPT-User, Claude-User: the paid gate's free allowance and API pitch handle them), API-key requests, and the
 * card and badge images.
 */
const INDEXERS = /googlebot|google-inspectiontool|storebot-google|bingbot|applebot|gptbot|oai-searchbot|claudebot|claude-searchbot|perplexitybot|bytespider|ccbot|duckduckbot|yandex|baiduspider|amazonbot|meta-externalagent|ahrefsbot|semrushbot|mj12bot|petalbot|dotbot|seznambot|dataforseobot|blexbot/i;
const OPEN_API = /^\/api\/(card|badge|cron)\//;

export function proxy(req: NextRequest) {
  const ua = req.headers.get("user-agent") ?? "";
  if (!INDEXERS.test(ua) || req.headers.get("x-karma-key") || OPEN_API.test(req.nextUrl.pathname)) return NextResponse.next();
  return new NextResponse("Karma's wallet and coin pages are read in a browser. Agents: https://karmawtf.app/credits\n", {
    status: 403,
    headers: { "content-type": "text/plain; charset=utf-8", "x-robots-tag": "noindex", "cache-control": "private, no-store" },
  });
}

export const config = {
  matcher: ["/w/:path*", "/coin/:path*", "/api/:path*"],
};
