import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { checkHealth } from "../scripts/smoke-health.mjs";

// Smoke test do deploy (ci.yml): só aprova quando /api/health responde ok com o sha do commit publicado.
// Se reprovar, o CI faz o rollback da Vercel.

let server: Server | undefined;

afterEach(() => new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())));

/** Servidor local que responde /api/health com as respostas dadas, na ordem (a última se repete). */
async function serve(responses: { status: number; body: unknown }[]) {
  const hits: string[] = [];
  server = createServer((req, res) => {
    hits.push(req.url ?? "");
    const next = responses[Math.min(hits.length - 1, responses.length - 1)];
    res.writeHead(next.status, { "content-type": "application/json" });
    res.end(typeof next.body === "string" ? next.body : JSON.stringify(next.body));
  });
  await new Promise<void>((resolve) => server!.listen(0, "127.0.0.1", resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, hits };
}

const quiet = { intervalMs: 1, log: () => undefined };

describe("checkHealth (smoke test do deploy)", () => {
  it("aprova quando ok e o sha conferem", async () => {
    const { url, hits } = await serve([{ status: 200, body: { ok: true, sha: "abc" } }]);
    expect(await checkHealth({ url, sha: "abc", ...quiet })).toBe(true);
    expect(hits).toEqual(["/api/health"]);
  });

  it("espera o deploy novo: tenta de novo enquanto o sha ainda é o antigo", async () => {
    const { url, hits } = await serve([
      { status: 200, body: { ok: true, sha: "antigo" } },
      { status: 200, body: { ok: true, sha: "antigo" } },
      { status: 200, body: { ok: true, sha: "novo" } },
    ]);
    expect(await checkHealth({ url, sha: "novo", ...quiet })).toBe(true);
    expect(hits).toHaveLength(3);
  });

  it("reprova depois de todas as tentativas com 503", async () => {
    const { url, hits } = await serve([{ status: 503, body: { ok: false } }]);
    expect(await checkHealth({ url, sha: "abc", attempts: 3, ...quiet })).toBe(false);
    expect(hits).toHaveLength(3);
  });

  it("reprova se o sha nunca chega, mesmo com ok", async () => {
    const { url } = await serve([{ status: 200, body: { ok: true, sha: "outro" } }]);
    expect(await checkHealth({ url, sha: "abc", attempts: 2, ...quiet })).toBe(false);
  });

  it("resposta que não é JSON ou servidor fora do ar não aprova", async () => {
    const { url } = await serve([{ status: 200, body: "<html>erro</html>" }]);
    expect(await checkHealth({ url, sha: "abc", attempts: 2, ...quiet })).toBe(false);
    expect(await checkHealth({ url: "http://127.0.0.1:1", sha: "abc", attempts: 2, timeoutMs: 500, ...quiet })).toBe(false);
  });
});
