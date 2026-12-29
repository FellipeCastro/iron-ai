/** Postgres error 23505 (unique violation); Drizzle wraps the driver error, so look through `cause`. */
export function isUniqueViolation(err: unknown) {
  for (let e: unknown = err, depth = 0; e && typeof e === "object" && depth < 5; e = (e as { cause?: unknown }).cause, depth++) {
    if ((e as { code?: unknown }).code === "23505") return true;
  }
  return false;
}

/** Shown on the site while the database is out. */
export const SERVICE_UNAVAILABLE = "Estamos com problemas no servidor e voltaremos em breve. Tente de novo mais tarde.";

/** `digest` of the page errors caused by an outage: the only field of a server error that reaches the browser in production. */
export const SERVICE_UNAVAILABLE_DIGEST = "SERVICE_UNAVAILABLE";

// Connection failures (08), out of resources (53) and server shutting down or starting (57P). Not 57014 (one slow query).
const OUTAGE_SQLSTATE = /^(08|53|57P)/;
// The Neon driver answers a query error with HTTP 400 and its fields. Any other status means the query never ran: 402 is
// the plan's monthly limit, 5xx the service itself.
const OUTAGE_MESSAGE = /^Server error \(HTTP status \d+\)|^Error connecting to database|exceeded the .*quota/i;

/**
 * Whether the database itself is out (plan limit reached, unreachable, shutting down), as opposed to a query it refused.
 * Only driver errors count: Drizzle's wrapper carries the query's parameters in its message, which the user can write.
 */
export function isDatabaseUnavailable(err: unknown) {
  for (let e: unknown = err, depth = 0; e && typeof e === "object" && depth < 5; e = (e as { cause?: unknown }).cause, depth++) {
    const { name, code, message } = e as { name?: unknown; code?: unknown; message?: unknown };
    if (name !== "NeonDbError") continue;
    return (typeof code === "string" && OUTAGE_SQLSTATE.test(code)) || (typeof message === "string" && OUTAGE_MESSAGE.test(message));
  }
  return false;
}

/** Runs a page's read, marking an outage with SERVICE_UNAVAILABLE_DIGEST so the error page can tell it from a bug. */
export async function markOutage<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read();
  } catch (err) {
    if (isDatabaseUnavailable(err)) Object.assign(err as object, { digest: SERVICE_UNAVAILABLE_DIGEST });
    throw err;
  }
}
