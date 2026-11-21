import type { NextConfig } from "next";

/**
 * The part of a CSP that can't break a page is enforced. The script list stays report-only until the Jupiter buy modal
 * and wallet sign-in have run under it: nonces would end static rendering, which is what keeps Vercel CPU low.
 */
const CSP = "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";
const CSP_REPORT = "script-src 'self' 'unsafe-inline' https://plugin.jup.ag https://*.jup.ag https://va.vercel-scripts.com";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{
      source: "/(.*)",
      headers: [
        { key: "Content-Security-Policy", value: CSP },
        { key: "Content-Security-Policy-Report-Only", value: CSP_REPORT },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      ],
    }];
  },
  /**
   * The engine reads seed/*.json and validation/*.json through lib/karma/corpus.ts, which in
   * production reads the gzipped packs scripts/pack-corpus.ts writes before the build. Tracing
   * can't see those dynamic reads, so the packs are included by hand on every route. The loose
   * folders, the CLI's .cache (1GB locally) and the quant lab caches are excluded so a deploy,
   * from git or from a laptop, never copies them into each function (Vercel bills per copy).
   */
  outputFileTracingIncludes: {
    "/**": ["./.pack/*.json.gz"],
  },
  /** Board tabs are static paths now; old ?tab= links (shared, indexed) land on them at the edge. */
  async redirects() {
    return [
      // Credits are gone (21 Nov 2026); old links land on the support section.
      { source: "/credits", destination: "/#token", permanent: true },
      { source: "/leaderboard", has: [{ type: "query", key: "tab", value: "(?<tab>highest|shame|unproven)" }], destination: "/leaderboard/:tab", permanent: true },
      { source: "/devs", has: [{ type: "query", key: "tab", value: "(?<tab>dumpers|clean|rest)" }], destination: "/devs/:tab", permanent: true },
    ];
  },
  outputFileTracingExcludes: {
    "/**": ["./validation/*.json", "./seed/*.json", "./seed/*/*.json", "./.cache/**", "./data/lab/**", "./launch-shots/**"],
  },
};

export default nextConfig;
