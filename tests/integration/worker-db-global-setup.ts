import type { TestProject } from "vitest/node";
import { loadTestEnv } from "./env";
import { createWorkerDatabases, usesWorkerDatabases } from "./worker-db";

// Roda depois do `global-setup.ts`, que confere o banco, obtém a trava e migra. O vitest desfaz na ordem inversa: as
// cópias são apagadas antes de a trava ser liberada. Fica separado porque o e2e usa só o `global-setup.ts`.
export default async function setup({ vitest }: TestProject) {
  const url = loadTestEnv().DATABASE_URL;
  if (!usesWorkerDatabases(url)) return;
  return createWorkerDatabases(url, vitest.config.maxWorkers, () => {
    console.error("\n[global-setup] outra execução assumiu um banco de worker. Abortando.\n");
    process.exit(1);
  });
}
