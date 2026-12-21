import "./db/env";
import { defineConfig } from "drizzle-kit";

// `generate` works offline; `migrate`, `push` and `studio` need a connection in .env.
// Migrations/DDL run as the owner role (DATABASE_URL_OWNER, falling back to DATABASE_URL).
// The app connects as the owner too (DATABASE_URL), and assumes `app_runtime` per transaction for the signed-in
// user's web requests (runAsUser in db/client.ts, drizzle/0027) and `app_bot` for the bot (runAsBot, drizzle/0033), so the RLS policies (drizzle/0009) apply there.
export default defineConfig({
  dialect: "postgresql",
  schema: "./db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: (process.env.DATABASE_URL_OWNER ?? process.env.DATABASE_URL)! },
  strict: true,
  verbose: true,
});
