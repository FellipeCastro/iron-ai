import { neon } from "@neondatabase/serverless";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { acquireLock, releaseLock, renewLock, SuiteRunningError } from "./lock";

// A trava que impede duas suítes no mesmo banco. Usa um schema próprio: o `test_lock` está com esta execução.

const SCHEMA = "test_lock_check";
const sql = neon(process.env.DATABASE_URL!);
const reset = () => sql.query(`drop schema if exists ${SCHEMA} cascade`);

beforeEach(reset);
afterAll(reset);

describe("trava da suíte de integração", () => {
  it("quando duas execuções começam juntas, então só uma obtém a trava", async () => {
    const results = await Promise.allSettled([acquireLock(sql, SCHEMA), acquireLock(sql, SCHEMA)]);

    expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
    const refused = results.find((r) => r.status === "rejected")!;
    expect(refused.reason).toBeInstanceOf(SuiteRunningError);
    expect(refused.reason.message).toMatch(/Já existe uma execução .*começou às \d\d:\d\d/);
  });

  it("quando a primeira termina, então a próxima obtém a trava", async () => {
    await releaseLock(sql, await acquireLock(sql, SCHEMA));

    await expect(acquireLock(sql, SCHEMA)).resolves.toMatchObject({ schema: SCHEMA });
  });

  it("quando a primeira foi interrompida, então a próxima assume, e a antiga não renova nem solta a trava dela", async () => {
    const dead = await acquireLock(sql, SCHEMA);
    await sql.query(`update ${SCHEMA}.suite set heartbeat_at = now() - interval '2 minutes'`);

    const next = await acquireLock(sql, SCHEMA);

    expect(await renewLock(sql, dead)).toBe(false);
    await releaseLock(sql, dead);
    expect(await renewLock(sql, next)).toBe(true);
    await expect(acquireLock(sql, SCHEMA)).rejects.toThrow(SuiteRunningError);
  });

  it("quando a execução atual roda, então ela segura a trava de verdade", async () => {
    await expect(acquireLock(sql)).rejects.toThrow(SuiteRunningError);
  });
});
