import { describe, expect, it } from "vitest";
import { assertTestDatabase } from "./integration/env";
import { workerCount, workerDatabaseUrl } from "./integration/worker-db";

const LOCAL = "postgres://iron_owner:iron@test.localtest.me:5432/iron_test";
const NEON = "postgresql://u:p@ep-test-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require";

describe("workerDatabaseUrl", () => {
  it("no Postgres local, troca só o nome do banco", () => {
    expect(workerDatabaseUrl(LOCAL, "1")).toBe("postgres://iron_owner:iron@test.localtest.me:5432/iron_test_w1");
    expect(workerDatabaseUrl(`${LOCAL}?sslmode=disable`, "3")).toBe("postgres://iron_owner:iron@test.localtest.me:5432/iron_test_w3?sslmode=disable");
  });

  it("não muda o host: a trava do banco de teste continua valendo", () => {
    const url = workerDatabaseUrl(LOCAL, "2");
    expect(() => assertTestDatabase(url, "test.localtest.me")).not.toThrow();
    expect(() => assertTestDatabase(url, "outro.localtest.me")).toThrow(/não é o TEST_DB_HOST/);
  });

  it("no Neon, devolve a mesma URL", () => {
    expect(workerDatabaseUrl(NEON, "2")).toBe(NEON);
  });

  it("sem worker válido, para em vez de usar o banco principal", () => {
    for (const id of [undefined, "", "0", "-1", "1.5", "x"]) expect(() => workerDatabaseUrl(LOCAL, id), String(id)).toThrow(/Worker do vitest inválido/);
  });

  it("recusa nome de banco que não pode ir no texto do SQL", () => {
    expect(() => workerDatabaseUrl("postgres://u:p@test.localtest.me/iron-test;drop", "1")).toThrow(/Nome de banco de teste inválido/);
    expect(() => workerDatabaseUrl("postgres://u:p@test.localtest.me", "1")).toThrow(/Nome de banco de teste inválido/);
  });
});

describe("workerCount", () => {
  it("no Neon é sempre 1: a suíte segue em série", () => {
    expect(workerCount(NEON, 16)).toBe(1);
  });

  it("no Postgres local acompanha as CPUs, até 4", () => {
    expect([1, 2, 4, 16].map((cpus) => workerCount(LOCAL, cpus))).toEqual([1, 2, 4, 4]);
  });
});
