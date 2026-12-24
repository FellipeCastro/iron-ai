import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { loadTestEnv } from "./tests/integration/env";
import { workerCount } from "./tests/integration/worker-db";

const root = (path: string) => fileURLToPath(new URL(path, import.meta.url));
const env = loadTestEnv();
// Sem DATABASE_URL, quem explica o problema é a trava do global-setup.
const workers = env.DATABASE_URL ? workerCount(env.DATABASE_URL, availableParallelism()) : 1;

// Testes de integração: banco real (Postgres local atrás do proxy HTTP do Neon, ou uma branch do Neon),
// serviços externos simulados.
// Variáveis vêm só do `.env.test`; o `.env` nunca é lido.
export default defineConfig({
  resolve: {
    alias: {
      "@": root("."),
      // `server-only` lança fora do bundler do Next.
      "server-only": root("tests/integration/helpers/empty.ts"),
    },
  },
  test: {
    include: ["tests/integration/**/*.test.ts"],
    env: { ...env, NODE_ENV: "test" },
    globalSetup: ["tests/integration/global-setup.ts", "tests/integration/worker-db-global-setup.ts"],
    // worker-db-setup primeiro: escolhe o banco do worker antes de `db/client.ts` ser importado.
    // neon-local antes do setup: os testes que chamam `neon()` direto também precisam do endpoint do proxy local.
    setupFiles: ["tests/integration/worker-db-setup.ts", "db/neon-local.ts", "tests/integration/setup.ts"],
    // Postgres local: arquivos em paralelo, um banco por worker (worker-db.ts). Neon: um banco só, em série.
    fileParallelism: workers > 1,
    maxWorkers: workers,
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
