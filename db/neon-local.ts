import { neonConfig } from "@neondatabase/serverless";

// The neon-http driver does not speak the Postgres protocol: it sends every query over HTTP to Neon's `/sql`
// endpoint. Locally (docker compose and CI) Postgres sits behind a Neon-compatible proxy
// (ghcr.io/timowilhelm/local-neon-http-proxy) that listens on plain HTTP, port 4444.
//
// The rule is by hostname: only `*.localtest.me` goes to the local proxy. The public localtest.me domain resolves
// every subdomain to 127.0.0.1, and inside the compose network the same names are aliases of the Postgres container.
// Any other host (production Neon) keeps the driver's default endpoint, unchanged.
//
// Import this module before the first `neon(...)` query.

const LOCAL_SUFFIX = ".localtest.me";
export const LOCAL_PROXY_PORT = 4444;

/** True for hosts served by the local proxy (`db.localtest.me`, `test.localtest.me`...). */
export function isLocalNeonHost(host: string): boolean {
  const lower = host.toLowerCase();
  return lower.endsWith(LOCAL_SUFFIX) && lower.length > LOCAL_SUFFIX.length;
}

type FetchEndpoint = Extract<typeof neonConfig.fetchEndpoint, (...args: never[]) => string>;

/** The HTTP endpoint of a query: `http://<host>:4444/sql` for local hosts, whatever `fallback` returns for the rest. */
export function localFetchEndpoint(fallback: FetchEndpoint): FetchEndpoint {
  return (host, port, options) => (isLocalNeonHost(host) ? `http://${host}:${LOCAL_PROXY_PORT}/sql` : fallback(host, port, options));
}

const INSTALLED = Symbol.for("iron-ai.neon-local");

function install() {
  const current = neonConfig.fetchEndpoint;
  // Already installed: the module can be evaluated more than once (vitest setupFiles and db/client.ts).
  if (typeof current === "function" && INSTALLED in current) return;
  const fallback: FetchEndpoint = typeof current === "function" ? current : () => current;
  neonConfig.fetchEndpoint = Object.assign(localFetchEndpoint(fallback), { [INSTALLED]: true });
}

install();
