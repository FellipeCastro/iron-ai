import { randomUUID } from "node:crypto";
import type { NeonQueryFunction, NeonQueryPromise } from "@neondatabase/serverless";

// Uma suíte por vez no banco de teste. Cada execução apaga e recria o schema `public`: sem a trava, a segunda derruba
// as tabelas da primeira e as duas falham sem nenhum erro no código. A trava fica em um schema próprio, que o
// global-setup não apaga, e é obtida ANTES de qualquer `drop`.

const HEARTBEAT_MS = 10_000;
/** Sem sinal por este tempo, a execução dona da trava morreu (Ctrl+C, terminal fechado) e a próxima assume. */
const STALE_SECONDS = 60;

type Sql = NeonQueryFunction<false, false>;

export type SuiteLock = { owner: string; schema: string };

export class SuiteRunningError extends Error {
  constructor(startedAt: string | undefined) {
    super(
      `[testes] Já existe uma execução usando este banco de teste${startedAt ? ` (começou às ${startedAt}, UTC)` : ""}. ` +
        "Nada foi apagado. Espere ela terminar. Se ela foi interrompida, a trava expira sozinha em até 1 minuto.",
    );
    this.name = "SuiteRunningError";
  }
}

/** Outra execução assumiu o banco: esta não pode alterar mais nada nele. */
export class LockLostError extends Error {
  constructor() {
    super("[testes] Outra execução assumiu o banco de teste. O preparo desta foi interrompido.");
    this.name = "LockLostError";
  }
}

/** Duas execuções criando o schema ao mesmo tempo: o `if not exists` do Postgres ainda pode dar erro de duplicidade. */
const isCreateRace = (err: unknown) => ["23505", "42P06", "42P07", "42710"].includes(String((err as { code?: unknown })?.code));

async function ensureTable(sql: Sql, schema: string) {
  for (let attempt = 0; ; attempt++) {
    try {
      await sql.query(`create schema if not exists ${schema}`);
      await sql.query(
        `create table if not exists ${schema}.suite (id int primary key check (id = 1), owner uuid not null, started_at timestamptz not null, heartbeat_at timestamptz not null)`,
      );
      return;
    } catch (err) {
      if (!isCreateRace(err) || attempt >= 3) throw err;
    }
  }
}

/** Obtém a trava ou lança SuiteRunningError. A chave primária decide entre duas tentativas simultâneas. */
export async function acquireLock(sql: Sql, schema = "test_lock"): Promise<SuiteLock> {
  await ensureTable(sql, schema);
  const owner = randomUUID();
  const taken = await sql.query(
    `insert into ${schema}.suite as s (id, owner, started_at, heartbeat_at) values (1, $1, now(), now())
     on conflict (id) do update set owner = excluded.owner, started_at = now(), heartbeat_at = now()
     where s.heartbeat_at < now() - make_interval(secs => ${STALE_SECONDS})
     returning owner`,
    [owner],
  );
  if (taken.length > 0) return { owner, schema };
  const [current] = await sql.query(`select to_char(started_at at time zone 'utc', 'HH24:MI') as started from ${schema}.suite`);
  throw new SuiteRunningError(current?.started);
}

/** Renova o sinal de vida. `false` = outra execução assumiu a trava (esta ficou mais de 1 minuto sem dar sinal). */
export async function renewLock(sql: Sql, { owner, schema }: SuiteLock): Promise<boolean> {
  return (await sql.query(`update ${schema}.suite set heartbeat_at = now() where owner = $1 returning owner`, [owner])).length > 0;
}

/** Libera só a própria trava: uma execução antiga não solta a de quem assumiu depois. */
export async function releaseLock(sql: Sql, { owner, schema }: SuiteLock) {
  await sql.query(`delete from ${schema}.suite where owner = $1`, [owner]);
}

type QueryOptions = { arrayMode?: boolean; fullResults?: boolean };

/**
 * Cliente em que cada comando só roda se a trava ainda for desta execução. A conferência vai na mesma transação e
 * segura a linha da trava até o fim dela: quem quiser assumir espera. Sem isso, uma execução que ficou parada e voltou
 * apagaria o banco de quem assumiu, antes de a próxima renovação perceber. O drizzle usa só `query` e `transaction`.
 */
export function lockedClient(sql: Sql, { owner, schema }: SuiteLock) {
  async function transaction(queries: NeonQueryPromise<false, false>[], options?: QueryOptions) {
    // Sem a linha, a divisão por zero desfaz a transação inteira.
    const guard = sql.query(`select 1 / count(*) from (select 1 from ${schema}.suite where owner = $1 for update) held`, [owner]) as NeonQueryPromise<false, false>;
    try {
      return (await sql.transaction([guard, ...queries], options)).slice(1);
    } catch (err) {
      throw (err as { code?: unknown }).code === "22012" ? new LockLostError() : err;
    }
  }
  const query = async (text: string, params?: unknown[], options?: QueryOptions) => (await transaction([sql.query(text, params) as NeonQueryPromise<false, false>], options))[0];
  return { query, transaction };
}

/** Renova a trava enquanto a suíte roda. Devolve a função que para de renovar e libera. */
export function holdLock(sql: Sql, lock: SuiteLock, onLost: () => void) {
  let released = false;
  const timer = setInterval(() => {
    // Falha de rede: a próxima renovação tenta de novo, e há folga de várias antes de a trava expirar.
    renewLock(sql, lock).then((held) => held || released || onLost(), () => undefined);
  }, HEARTBEAT_MS);
  return async () => {
    // Uma renovação ainda sem resposta vai achar a trava já apagada: isso não é perda.
    released = true;
    clearInterval(timer);
    await releaseLock(sql, lock);
  };
}
