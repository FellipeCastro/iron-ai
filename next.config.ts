import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

// Commit being served, returned by /api/health so the deploy smoke test (ci.yml) can tell the new deployment from
// the old one. Inlined at build time: the CI build sets APP_COMMIT_SHA, Vercel's Git builds set VERCEL_GIT_COMMIT_SHA.
const APP_COMMIT_SHA = process.env.APP_COMMIT_SHA || process.env.VERCEL_GIT_COMMIT_SHA || "dev";

// Hot reload inside Docker Desktop (docker-compose.yml): the bind mount from the Windows/macOS host does not deliver
// file system events, so the dev container turns on Turbopack's polling. Unset everywhere else.
const pollIntervalMs = Number(process.env.NEXT_POLL_INTERVAL_MS) || undefined;

const nextConfig: NextConfig = {
  env: { APP_COMMIT_SHA },
  ...(pollIntervalMs && { watchOptions: { pollIntervalMs } }),
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withSentryConfig(nextConfig, {
  org: "fellipe-castro",
  project: "iron-ai",

  // Source maps are uploaded only when SENTRY_AUTH_TOKEN is set (Vercel/CI); local builds skip it.
  authToken: process.env.SENTRY_AUTH_TOKEN,
  widenClientFileUpload: true,

  // Only print logs for uploading source maps in CI
  silent: !process.env.CI,
});
