import { neonConfig } from "@neondatabase/serverless";
import { describe, expect, it } from "vitest";
import { isLocalNeonHost, localFetchEndpoint } from "@/db/neon-local";

// O proxy HTTP local só pode receber consultas de hosts *.localtest.me. Qualquer outro host (produção) precisa
// continuar no endpoint padrão do driver.
describe("neon-local", () => {
  const fallback = (host: string) => `https://fallback.${host}/sql`;
  const endpoint = localFetchEndpoint(fallback);

  it("manda hosts *.localtest.me para o proxy local na porta 4444", () => {
    expect(endpoint("db.localtest.me", 5432)).toBe("http://db.localtest.me:4444/sql");
    expect(endpoint("test.localtest.me", "5432")).toBe("http://test.localtest.me:4444/sql");
  });

  it("mantém o endpoint padrão para o Neon", () => {
    expect(endpoint("ep-cool-name-123456-pooler.us-east-2.aws.neon.tech", 5432)).toBe(
      "https://fallback.ep-cool-name-123456-pooler.us-east-2.aws.neon.tech/sql",
    );
  });

  it("não aceita hosts que só contêm localtest.me", () => {
    expect(isLocalNeonHost("localtest.me.evil.com")).toBe(false);
    expect(isLocalNeonHost("evillocaltest.me")).toBe(false);
    expect(isLocalNeonHost("localtest.me")).toBe(false);
    expect(endpoint("localtest.me.evil.com", 5432)).toBe("https://fallback.localtest.me.evil.com/sql");
  });

  it("fica instalado no driver sem mudar o endpoint de produção", () => {
    const installed = neonConfig.fetchEndpoint;
    expect(typeof installed).toBe("function");
    if (typeof installed !== "function") return;
    expect(installed("db.localtest.me", 5432)).toBe("http://db.localtest.me:4444/sql");
    // Padrão do driver: troca o primeiro rótulo do host por `api.`.
    expect(installed("ep-cool-name-123456.us-east-2.aws.neon.tech", 5432)).toBe("https://api.us-east-2.aws.neon.tech/sql");
  });
});
