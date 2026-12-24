import { loadTestEnv } from "./env";
import { workerDatabaseUrl } from "./worker-db";

// Primeiro setupFile: `db/client.ts` lê DATABASE_URL ao ser importado, então a troca vem antes de tudo.
// Parte sempre do `.env.test`, e não do valor atual, para que repetir a troca dê o mesmo resultado.
process.env.DATABASE_URL = workerDatabaseUrl(loadTestEnv().DATABASE_URL, process.env.VITEST_POOL_ID);
