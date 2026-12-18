import { defineConfig, devices } from "@playwright/test";
import { BASE_URL, e2eEnv, PORT } from "./e2e/env";

// Ponta a ponta no navegador, com Clerk e Stripe reais em modo teste: `npm run test:e2e`. Fica fora do `npm test` e do
// CI: depende das chaves do `.env` e da tela de pagamento do Stripe, que pode mudar sem aviso.
export default defineConfig({
  testDir: "e2e",
  globalSetup: "./e2e/global-setup.ts",
  workers: 1,
  timeout: 150_000,
  expect: { timeout: 20_000 },
  reporter: "list",
  outputDir: "test-results",
  use: { ...devices["Desktop Chrome"], baseURL: BASE_URL, locale: "pt-BR", navigationTimeout: 60_000, actionTimeout: 20_000, screenshot: "only-on-failure" },
  webServer: {
    command: `npx next dev -p ${PORT}`,
    url: BASE_URL,
    // Um servidor já aberto nesta porta poderia estar usando outro banco.
    reuseExistingServer: false,
    timeout: 120_000,
    env: e2eEnv(),
  },
});
