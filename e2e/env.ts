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
    ...Object.fromEntries(Object.keys(dev).map((name) => [name, ""])),
    ...real,
    DATABASE_URL: test.DATABASE_URL,
    DATABASE_URL_OWNER: test.DATABASE_URL,
    NEXT_PUBLIC_SITE_URL: BASE_URL,
  };
}
