import * as Sentry from "@sentry/nextjs";
import { connection } from "next/server";
import { checkDatabase } from "@/lib/services/health";

// Public health check (no session) for the deploy smoke test in .github/workflows/ci.yml: it confirms that the new
// production deployment answers, reaches the database and is the expected commit (`sha`, inlined at build time by
// next.config.ts). The error goes to Sentry, never into the response.

const noStore = { "cache-control": "no-store" };

export async function GET() {
  // Always per request: with cacheComponents a GET handler could otherwise be prerendered at build time.
  await connection();
  try {
    await checkDatabase();
    return Response.json({ ok: true, sha: process.env.APP_COMMIT_SHA ?? "dev" }, { headers: noStore });
  } catch (err) {
    Sentry.captureException(err, { tags: { route: "health" } });
    return Response.json({ ok: false }, { status: 503, headers: noStore });
  }
}
