import type { MetadataRoute } from "next";

// Crawlers render pages with JavaScript, so every wallet or coin page Google loads also hit the live scoring APIs
// (/api/behavior, /api/callouts, /api/dev, /api/coin): the bulk of the function CPU, and the wallet and coin pages
// themselves are one fresh render each. Crawlers get neither (Pedro, 20 Oct: real visitors come from X, not search);
// the home page, board, /proof, /glossary and the other static pages stay indexed, and so do the card and badge
// images. Link-preview bots (X, Telegram, Discord…) keep everything so shared cards still unfurl.
const PREVIEW_BOTS = ["Twitterbot", "facebookexternalhit", "TelegramBot", "Discordbot", "Slackbot", "LinkedInBot", "WhatsApp"];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: PREVIEW_BOTS, allow: "/" },
      { userAgent: "*", allow: ["/", "/api/card/", "/api/badge/"], disallow: ["/api/", "/w/", "/coin/"] },
    ],
  };
}
