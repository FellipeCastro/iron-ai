import { NeonDbError } from "@neondatabase/serverless";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { describe, expect, it } from "vitest";
import { isDatabaseUnavailable, markOutage, SERVICE_UNAVAILABLE_DIGEST } from "@/lib/db-errors";

const QUOTA = 'Server error (HTTP status 402): {"message":"Your account or project has exceeded the compute time quota. Upgrade your plan to increase limits."}';

const wrapped = (cause: Error, params: unknown[] = []) => new DrizzleQueryError("select 1", params, cause);
const withCode = (code: string) => Object.assign(new NeonDbError("falha"), { code });

describe("isDatabaseUnavailable", () => {
  it.each([
    ["limite mensal do Neon (402)", new NeonDbError(QUOTA)],
    ["serviço do Neon fora (503)", new NeonDbError("Server error (HTTP status 503): ")],
    ["sem conexão", new NeonDbError("Error connecting to database: TypeError: fetch failed")],
    ["limite avisado como erro de consulta", new NeonDbError("Your project has exceeded the data transfer quota.")],
    ["banco sem conexões livres", withCode("53300")],
    ["banco desligando", withCode("57P01")],
  ])("quando é %s, então reconhece, direto ou embrulhado pelo Drizzle", (_, err) => {
    expect(isDatabaseUnavailable(err)).toBe(true);
    expect(isDatabaseUnavailable(wrapped(err))).toBe(true);
  });

  it.each([
    ["registro duplicado", withCode("23505")],
    ["consulta cancelada por tempo", withCode("57014")],
    ["erro de outro serviço", new Error("Server error (HTTP status 503): ")],
    ["nada", undefined],
  ])("quando é %s, então não reconhece", (_, err) => {
    expect(isDatabaseUnavailable(err)).toBe(false);
  });

  it("quando só o texto digitado pelo usuário fala em limite, então não reconhece", () => {
    expect(isDatabaseUnavailable(wrapped(withCode("23514"), ["exceeded the compute time quota"]))).toBe(false);
  });
});

describe("markOutage", () => {
  it("quando o banco está fora, então relança o mesmo erro com o digest da tela de aviso", async () => {
    const err = wrapped(new NeonDbError(QUOTA));
    await expect(markOutage(() => Promise.reject(err))).rejects.toBe(err);
    expect(err).toHaveProperty("digest", SERVICE_UNAVAILABLE_DIGEST);
  });

  it("quando é outro erro, então não marca", async () => {
    const err = new Error("bug");
    await expect(markOutage(() => Promise.reject(err))).rejects.toBe(err);
    expect(err).not.toHaveProperty("digest");
  });
});
