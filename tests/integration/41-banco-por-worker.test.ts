import { neon } from "@neondatabase/serverless";
import { sql as raw } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { loadTestEnv } from "./env";
import { createUser } from "./helpers/factories";
import { usesWorkerDatabases } from "./worker-db";

const mainUrl = loadTestEnv().DATABASE_URL;
const local = usesWorkerDatabases(mainUrl);
const nameOf = (url: string) => new URL(url).pathname.slice(1);

describe("banco de cada worker", () => {
  it("quando um teste roda, então o app e o SQL direto usam o banco do próprio worker", async () => {
    const expected = local ? `${nameOf(mainUrl)}_w${process.env.VITEST_POOL_ID}` : nameOf(mainUrl);

    const viaApp = await db.execute<{ name: string }>(raw`select current_database() as name`);
    const [direct] = await neon(process.env.DATABASE_URL!)`select current_database() as name`;

    expect(viaApp.rows[0].name).toBe(expected);
    expect(direct.name).toBe(expected);
  });

  // No Neon a suíte roda em série, no próprio banco principal: não há cópia para isolar.
  it.runIf(local)("quando um teste grava, então o banco principal continua vazio", async () => {
    await createUser();

    const [{ n }] = await neon(mainUrl)`select count(*)::int as n from users`;

    expect(n).toBe(0);
  });

  it.runIf(local)("quando a cópia é criada, então vem migrada e com uma trava só dela", async () => {
    const copy = neon(process.env.DATABASE_URL!);
    const main = neon(mainUrl);
    const migrations = (sql: typeof copy) => sql`select hash from drizzle.__drizzle_migrations order by id`;
    const owners = (sql: typeof copy) => sql`select owner from test_lock.suite`;

    const applied = await migrations(copy);
    expect(applied.length).toBeGreaterThan(0);
    expect(applied).toEqual(await migrations(main));

    const [own, suite] = [await owners(copy), await owners(main)];
    expect([own.length, suite.length]).toEqual([1, 1]);
    expect(own[0].owner).not.toBe(suite[0].owner);
  });
});
