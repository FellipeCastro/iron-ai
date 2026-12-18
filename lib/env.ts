// Server-side env access. Read lazily so modules can be imported by tools/tests without every secret.

export class MissingEnvError extends Error {
  constructor(name: string) {
    super(`${name} is not set`);
    this.name = "MissingEnvError";
  }
}

export function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new MissingEnvError(name);
  return value;
}

export function numberEnv(name: string, fallback: number) {
  const raw = process.env[name];
  const value = raw ? Number(raw) : NaN;
  return Number.isFinite(value) ? value : fallback;
}

/**
 * Public site URL, used for canonicals, sitemap, OG tags and links sent in Telegram messages and emails.
 * A production Vercel build without NEXT_PUBLIC_SITE_URL falls back to the project's production domain,
 * so canonicals never point at localhost.
 */
export const siteUrl = () => {
  const vercelProduction =
    process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined;
  return (process.env.NEXT_PUBLIC_SITE_URL ?? vercelProduction ?? "http://localhost:3000").replace(/\/$/, "");
};
