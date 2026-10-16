import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
  outputFileTracingExcludes: {
    "/**": ["./validation/*.json", "./seed/*.json", "./seed/*/*.json", "./.cache/**", "./data/lab/**", "./launch-shots/**"],
  },
};

export default nextConfig;
