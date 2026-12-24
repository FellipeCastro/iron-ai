import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { isLocalNeonHost } from "../../db/neon-local";
import { acquireLock, holdLock } from "./lock";

// Um banco por worker do vitest, para os arquivos de teste rodarem em paralelo. Só no Postgres local (compose e CI):
// cada worker usa uma cópia do `iron_test` já migrado. No Neon não há cópias, e a suíte segue em série num banco só.
// Só o nome do banco muda, nunca o host: as travas de `env.ts` valem igual para as cópias.

/** Teto de workers: cada consulta passa pelo proxy do Neon, que disputa a CPU com os testes. */
const MAX_WORKERS = 4;

type Sql = NeonQueryFunction<false, false>;

export const usesWorkerDatabases = (url: string) => isLocalNeonHost(new URL(url).hostname);

/** Quantos arquivos de teste rodam ao mesmo tempo: 1 no Neon, até MAX_WORKERS no Postgres local. */
export const workerCount = (url: string, cpus: number) => (usesWorkerDatabases(url) ? Math.max(1, Math.min(MAX_WORKERS, cpus)) : 1);

const databaseName = (url: string) => new URL(url).pathname.slice(1);

function withDatabase(url: string, name: string) {
  const next = new URL(url);
  next.pathname = `/${name}`;
  return next.toString();
}

function workerDatabaseName(url: string, worker: number) {
  const base = databaseName(url);
  // O nome vai no texto do CREATE/DROP DATABASE, que não aceita parâmetro.
  if (!/^[a-z][a-z0-9_]*$/.test(base)) throw new Error(`[testes] Nome de banco de teste inválido: "${base}".`);
  if (!Number.isInteger(worker) || worker < 1) throw new Error(`[testes] Worker do vitest inválido: ${worker}.`);
  return `${base}_w${worker}`;
}

/** A connection string do worker (`VITEST_POOL_ID`, a partir de 1). No Neon, a própria `url`. */
export function workerDatabaseUrl(url: string, poolId: string | undefined) {
  return usesWorkerDatabases(url) ? withDatabase(url, workerDatabaseName(url, Number(poolId))) : url;
}

/** Copia o banco de `url`. O Postgres recusa a cópia com alguém conectado, e o proxy mantém conexões ociosas abertas. */
async function cloneDatabase(admin: Sql, url: string, clone: string) {
  const template = databaseName(url);
  for (let attempt = 1; ; attempt++) {
    await admin.query("select pg_terminate_backend(pid) from pg_stat_activity where datname = $1", [template]);
    try {
      await admin.query(`create database ${clone} template ${template}`);
      return;
    } catch (err) {
      // 55006: alguém (ex.: a renovação da trava) reconectou entre os dois comandos.
      if ((err as { code?: unknown }).code !== "55006" || attempt >= 3) throw err;
    }
  }
}

/**
 * Cria uma cópia por worker e devolve a função que as apaga. Chame só com a trava da suíte obtida e o banco de `url`
 * migrado. Cada cópia segura a própria trava: a linha copiada do original não seria renovada e venceria em 1 minuto.
 */
export async function createWorkerDatabases(url: string, count: number, onLost: () => void): Promise<() => Promise<void>> {
  const admin = neon(withDatabase(url, "postgres"));
  const names = Array.from({ length: count }, (_, i) => workerDatabaseName(url, i + 1));
  const releases: (() => Promise<void>)[] = [];

  // Todas juntas de propósito. O DROP DATABASE espera um checkpoint, que grava em disco os arquivos dos TRUNCATEs de
  // todos os bancos, menos os dos que já estão sendo apagados: uma por vez, a espera passava de 1 minuto.
  const dropAll = () => Promise.all(names.map((name) => admin.query(`drop database if exists ${name} with (force)`)));
  const cleanup = async () => {
    // Uma trava que não deu para soltar some com o banco dela.
    await Promise.allSettled(releases.splice(0).map((release) => release()));
    await dropAll();
  };

  await dropAll(); // sobras de uma execução interrompida
  try {
    for (const name of names) {
      await cloneDatabase(admin, url, name);
      const sql = neon(withDatabase(url, name));
      await sql.query("delete from test_lock.suite");
      releases.push(holdLock(sql, await acquireLock(sql), onLost));
    }
  } catch (err) {
    await cleanup().catch(() => undefined);
    throw err;
  }
  return cleanup;
}
