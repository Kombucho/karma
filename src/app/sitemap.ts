import type { MetadataRoute } from "next";
import { getLiveLeaderboard } from "@/lib/karma/data";

// What Karma wants found in search: the board, the explainers, and every graded caller's page ("is @handle legit").
// Coin pages and ungraded wallets stay out (see robots.ts and the wallet page's noindex).
export const revalidate = 86400;

const SITE = "https://karmawtf.app";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const pages = ["", "/leaderboard", "/devs", "/proof", "/receipts", "/glossary", "/methodology", "/audit", "/credits"].map((p) => ({
    url: `${SITE}${p}`,
    changeFrequency: "daily" as const,
    priority: p === "" ? 1 : 0.8,
  }));
  const board = await getLiveLeaderboard().catch(() => null);
  const callers = [...(board?.highest ?? []), ...(board?.shame ?? [])]
    .filter((r) => r.grade)
    .map((r) => ({ url: `${SITE}/w/${r.wallet}`, changeFrequency: "weekly" as const, priority: 0.6 }));
  return [...pages, ...callers];
}
