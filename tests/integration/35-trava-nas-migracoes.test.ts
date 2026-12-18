import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { sql as raw } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { acquireLock, lockedClient, LockLostError } from "./lock";

// O preparo do banco (apagar o schema, migrar) só vale enquanto a trava é desta execução. Usa um schema próprio.

const SCHEMA = "test_lock_fence";
const sql = neon(process.env.DATABASE_URL!);
const reset = () => sql.query(`drop schema if exists ${SCHEMA} cascade`);
const tables = async () => (await sql.query("select tablename from pg_tables where schemaname = $1 order by 1", [SCHEMA])).map((t) => t.tablename);

beforeEach(reset);
afterAll(reset);

describe("comandos presos à trava", () => {
  it("quando a trava é desta execução, então roda, direto e pelo drizzle", async () => {
    const client = lockedClient(sql, await acquireLock(sql, SCHEMA));

    await client.transaction([sql.query(`create table ${SCHEMA}.a (id int)`), sql.query(`create table ${SCHEMA}.b (id int)`)]);
    const res = await drizzle({ client: client as unknown as typeof sql }).execute(raw`select 1 as one`);

    expect(await tables()).toEqual(["a", "b", "suite"]);
    expect(res.rows).toEqual([{ one: 1 }]);
  });

  it("quando outra execução assumiu, então a antiga não altera mais nada", async () => {
    const old = lockedClient(sql, await acquireLock(sql, SCHEMA));
    await sql.query(`update ${SCHEMA}.suite set heartbeat_at = now() - interval '2 minutes'`);
    await acquireLock(sql, SCHEMA);

    await expect(old.transaction([sql.query(`create table ${SCHEMA}.a (id int)`)])).rejects.toThrow(LockLostError);
    await expect(old.query(`create table ${SCHEMA}.b (id int)`)).rejects.toThrow(LockLostError);

    expect(await tables()).toEqual(["suite"]);
  });
});
