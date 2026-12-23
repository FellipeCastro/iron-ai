import { afterEach, describe, expect, it, vi } from "vitest";
import { serviceDb } from "@/db";
import { GET } from "@/app/api/health/route";
import { sentryMock, signOut } from "./helpers/mocks";

// `connection()` só funciona dentro de uma requisição do Next. Como `next/headers` e `next/cache` no setup, é simulado.
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<typeof import("next/server")>()), connection: vi.fn(async () => undefined) }));

// /api/health: usado pelo smoke test do deploy (ci.yml). Público, confere o banco e devolve o commit publicado.
describe("GET /api/health", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("responde 200 com ok e o sha, sem sessão", async () => {
    signOut();
    vi.stubEnv("APP_COMMIT_SHA", "0123456789abcdef");
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, sha: "0123456789abcdef" });
  });

  it("sem APP_COMMIT_SHA (dev), o sha é 'dev'", async () => {
    vi.stubEnv("APP_COMMIT_SHA", undefined);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, sha: "dev" });
  });

  it("banco fora do ar: 503 sem detalhes do erro, que vai para o Sentry", async () => {
    const err = new Error("connect ECONNREFUSED ep-secret-host.neon.tech");
    vi.spyOn(serviceDb, "execute").mockRejectedValueOnce(err);
    const res = await GET();
    expect(res.status).toBe(503);
    const body = await res.text();
    expect(JSON.parse(body)).toEqual({ ok: false });
    expect(body).not.toContain("ep-secret-host");
    expect(sentryMock.captureException).toHaveBeenCalledWith(err, { tags: { route: "health" } });
  });
});
