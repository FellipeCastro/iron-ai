import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { assertNotCiDatabase, assertTestDatabase, loadTestEnv } from "../tests/integration/env";

// Ambiente do teste de ponta a ponta: banco do `.env.test` (apagado a cada execução, nunca o do `.env`) e as chaves de
// MODO TESTE do Clerk e do Stripe que estão no `.env`, porque aqui os dois serviços são de verdade.

export const PORT = 3100;
export const BASE_URL = `http://localhost:${PORT}`;

/** Lidas do `.env`, com o começo exigido de cada uma: uma chave de produção (`_live_`) faz o teste parar. */
const REAL_KEYS: Record<string, RegExp> = {
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: /^pk_test_/,
  CLERK_SECRET_KEY: /^sk_test_/,
  STRIPE_SECRET_KEY: /^(sk|rk)_test_/,
  STRIPE_PRICE_MONTHLY: /^price_/,
  STRIPE_PRICE_ANNUAL: /^price_/,
};

/**
 * Integrações que ficam desligadas. A lista é fixa porque o servidor herda as variáveis do terminal, e o Next lê também
 * `.env.local` e afins: uma chave que só existe lá não apareceria entre as do `.env`.
 */
const DISABLED = [
  "CLERK_WEBHOOK_SIGNING_SECRET",
  "EMAIL_FROM",
  "EMAIL_REPLY_TO",
  "EMAIL_UNSUBSCRIBE_SECRET",
  "GOOGLE_ANALYTICS_ID",
  "GOOGLE_SITE_VERIFICATION",
  "NEXT_PUBLIC_SENTRY_DSN",
  "OPENAI_API_KEY",
  "RESEND_API_KEY",
  "SENTRY_AUTH_TOKEN",
  "STRIPE_WEBHOOK_SECRET",
  "TELEGRAM_BOT_TOKEN",
  "TELEGRAM_BOT_USERNAME",
  "TELEGRAM_WEBHOOK_SECRET",
  "TRIGGER_SECRET_KEY",
];

export function e2eEnv(): Record<string, string> {
  const test = loadTestEnv();
  assertTestDatabase(test.DATABASE_URL, test.TEST_DB_HOST);
  assertNotCiDatabase(test);

  const dev = existsSync(".env") ? (parseEnv(readFileSync(".env", "utf8")) as Record<string, string>) : {};
  const real: Record<string, string> = {};
  for (const [name, expected] of Object.entries(REAL_KEYS)) {
    const value = process.env[name] || dev[name];
    if (!value || !expected.test(value)) throw new Error(`[e2e] ${name} ausente no .env ou não é do modo teste (esperado ${expected}).`);
    real[name] = value;
  }

  return {
    // O Next carrega o `.env` sozinho, mas não troca o que já está definido: cada variável de lá entra vazia, para
    // que Telegram, Resend, Trigger.dev, Sentry e OpenAI fiquem desligados e nada saia em nome do app.
    ...Object.fromEntries([...DISABLED, ...Object.keys(dev)].map((name) => [name, ""])),
    ...real,
    DATABASE_URL: test.DATABASE_URL,
    DATABASE_URL_OWNER: test.DATABASE_URL,
    NEXT_PUBLIC_SITE_URL: BASE_URL,
  };
}
