// Smoke test do deploy de produção (job deploy-vercel em .github/workflows/ci.yml).
//
//   node scripts/smoke-health.mjs <url-base> <sha-esperado>
//
// Chama <url-base>/api/health até a resposta ter `ok: true` e o `sha` do commit publicado. Sai com 0 quando
// confere e com 1 depois de todas as tentativas, e aí o CI faz o rollback. Node puro (sem dependências): o job não
// roda `npm ci`.

import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

/**
 * @param {{ url: string, sha: string, attempts?: number, intervalMs?: number, timeoutMs?: number,
 *   log?: (line: string) => void, fetchFn?: typeof fetch }} options
 * @returns {Promise<boolean>}
 */
export async function checkHealth({ url, sha, attempts = 10, intervalMs = 10_000, timeoutMs = 10_000, log = console.log, fetchFn = fetch }) {
  const endpoint = `${url.replace(/\/+$/, "")}/api/health`;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let outcome;
    try {
      const res = await fetchFn(endpoint, { cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
      const body = await res.json().catch(() => null);
      if (res.status === 200 && body?.ok === true && body.sha === sha) {
        log(`[smoke] tentativa ${attempt}: ok, sha ${body.sha}`);
        return true;
      }
      outcome = `HTTP ${res.status}, ok=${body?.ok}, sha=${body?.sha ?? "?"}`;
    } catch (err) {
      outcome = `erro: ${err instanceof Error ? err.message : String(err)}`;
    }
    log(`[smoke] tentativa ${attempt}/${attempts}: ${outcome} (esperado ok=true, sha=${sha})`);
    if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  return false;
}

const isMain = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;

if (isMain) {
  const [url, sha] = process.argv.slice(2);
  if (!url || !sha) {
    console.error("uso: node scripts/smoke-health.mjs <url-base> <sha-esperado>");
    process.exit(2);
  }
  const ok = await checkHealth({
    url,
    sha,
    attempts: Number(process.env.SMOKE_ATTEMPTS) || undefined,
    intervalMs: Number(process.env.SMOKE_INTERVAL_MS) || undefined,
  });
  if (!ok) console.error(`[smoke] ${url}/api/health não confirmou o deploy de ${sha}.`);
  process.exit(ok ? 0 : 1);
}
