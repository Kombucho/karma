import type { MetadataRoute } from "next";

// Crawlers render pages with JavaScript, so every page Google loaded also hit the live scoring APIs (/api/behavior,
// /api/callouts, /api/dev, /api/coin): the bulk of the function CPU. Crawlers get no APIs and no coin pages (a coin
// page is a scan, the paid product); graded callers' wallet pages stay indexed, since they render from the saved
// report and are what people search for. The sitemap lists them. Link-preview bots (X, Telegram, Discord…) keep
// everything so shared cards still unfurl.
const PREVIEW_BOTS = ["Twitterbot", "facebookexternalhit", "TelegramBot", "Discordbot", "Slackbot", "LinkedInBot", "WhatsApp"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: PREVIEW_BOTS, allow: "/" },
      { userAgent: "*", allow: ["/", "/api/card/", "/api/badge/"], disallow: ["/api/", "/coin/", "/w/*/opengraph-image"] },
    ],
    sitemap: "https://karmawtf.app/sitemap.xml",
  };
}
