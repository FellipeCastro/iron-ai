import { beforeEach, vi } from "vitest";
import { assertTestDatabase } from "./env";
import { truncateAll } from "./helpers/db";
import { drainInFlight } from "./helpers/in-flight";
import {
  clerkBackendModule,
  clerkModule,
  FakeOpenAI,
  installFetchStub,
  nextCacheMock,
  nextHeadersMock,
  resetMocks,
  sentryMock,
  stripeModule,
  triggerSdkModule,
} from "./helpers/mocks";

// Roda antes de cada arquivo de teste. Só o que é externo é simulado: banco, regras de negócio e a
// lógica de acesso rodam de verdade.

vi.mock("@clerk/nextjs/server", () => clerkModule);
vi.mock("@clerk/backend", () => clerkBackendModule);
vi.mock("@trigger.dev/sdk", () => triggerSdkModule);
vi.mock("@sentry/nextjs", () => sentryMock);
vi.mock("@sentry/node", () => sentryMock);
vi.mock("next/cache", () => nextCacheMock);
vi.mock("next/headers", () => nextHeadersMock);
vi.mock("openai", () => ({ default: FakeOpenAI }));
vi.mock("openai/helpers/zod", () => ({ zodTextFormat: (_schema: unknown, name: string) => ({ type: "json_schema", name }) }));
// Mantém `planOf`/`priceId` reais; troca só o cliente do Stripe (a verificação de assinatura de webhook segue real).
// O cliente fica em `stripe-client` (usado também pelo worker do Trigger); `lib/stripe` o reexporta.
vi.mock("@/lib/stripe-client", async (importOriginal) => ({ ...(await importOriginal<typeof import("@/lib/stripe-client")>()), ...stripeModule }));

installFetchStub();

// Segunda trava (a primeira é o globalSetup): se o ambiente mudou, nenhum teste roda.
assertTestDatabase(process.env.DATABASE_URL, process.env.TEST_DB_HOST);

beforeEach(async () => {
  assertTestDatabase(process.env.DATABASE_URL, process.env.TEST_DB_HOST);
  // Trabalho do bot que sobreviveu ao teste anterior (timeout) termina antes de limpar mocks e banco.
  await drainInFlight();
  resetMocks();
  await truncateAll();
});
