import { AsyncLocalStorage } from "node:async_hooks";
import { neon, type NeonQueryFunction, type NeonQueryPromise } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import "./neon-local";
import * as schema from "./schema";

// Sem `server-only` de propósito: o worker do Trigger.dev e os scripts `tsx` rodam fora do Next.js,
// onde `server-only` lança. Código web importa `@/db` (db/index.ts), que tem a trava.
if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL is not set");
}

// HTTP driver: one round-trip per query, no pooling needed on serverless.
// No interactive transactions — use `db.batch([...])` for atomic multi-statement writes.
const base = neon(process.env.DATABASE_URL);

/**
 * The owner connection, which bypasses RLS. For the server side: multi-user crons, webhooks, billing, limits, the
 * `messages` log and scripts. The user isolation of these paths comes from their own `where user_id` filters,
 * except for the `messages` log (lib/services/messages.ts): it is keyed by Telegram's `update_id`, and a row may have no
 * user, because messages from chats that are not linked are logged too.
 */
export const serviceDb = drizzle({ client: base, schema });

type QueryOptions = { arrayMode?: boolean; fullResults?: boolean };
type Send = (queries: ScopedQuery[], options?: QueryOptions) => Promise<unknown[]>;

/**
 * A query of a user-scoped client. It is never sent on its own: awaiting it sends a transaction that first assumes
 * the user, and `db.batch` hands it to the client's `transaction`, which does the same for the whole batch.
 */
class ScopedQuery implements PromiseLike<unknown> {
  constructor(
    readonly text: string,
    readonly params: unknown[] | undefined,
    readonly options: QueryOptions | undefined,
    private readonly send: Send,
  ) {}

  then<A = unknown, B = never>(onFulfilled?: ((value: unknown) => A | PromiseLike<A>) | null, onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null) {
    return this.send([this], this.options).then((results) => results[0]).then(onFulfilled, onRejected);
  }
}

/**
 * Roles the owner can assume per transaction. `app_bot` inherits `app_runtime` and adds what only the bot writes
 * (drizzle/0033). The name goes into the SQL text (SET ROLE takes no parameter), hence the closed list.
 */
type ScopedRole = "app_runtime" | "app_bot";

/**
 * A Neon client whose every statement runs as `role` acting for `userId`, so the RLS policies (drizzle/0009)
 * apply. neon-http has no session: the role and `app.user_id` are set with SET LOCAL / set_config(..., true) at the
 * start of each transaction, and end with it. The owner can assume the roles (drizzle/0027, 0033).
 */
function userScopedClient(userId: string, role: ScopedRole) {
  const send: Send = async (queries, options) => {
    const results = await base.transaction(
      [
        base.query("select set_config('app.user_id', $1, true)", [userId]),
        base.query(`set local role ${role}`),
        // Per-query options (arrayMode, fullResults) are kept: drizzle mixes both modes inside one batch.
        ...queries.map((q) => base.query(q.text, q.params ?? [], q.options) as NeonQueryPromise<false, false>),
      ],
      { arrayMode: options?.arrayMode ?? true, fullResults: options?.fullResults ?? true },
    );
    return results.slice(2);
  };
  const query = (text: string, params?: unknown[], options?: QueryOptions) => new ScopedQuery(text, params, options, send);
  // drizzle's neon-http session only calls `query` (or the client itself) and `transaction`.
  return Object.assign(query, { query, transaction: (queries: ScopedQuery[], options?: QueryOptions) => send(queries, options) });
}

const userDbs = new AsyncLocalStorage<typeof serviceDb>();

function runAs<T>(role: ScopedRole, userId: string, fn: () => Promise<T>): Promise<T> {
  const scoped = drizzle({ client: userScopedClient(userId, role) as unknown as NeonQueryFunction<false, false>, schema });
  return userDbs.run(scoped, fn);
}

/**
 * Runs `fn` with `db` acting as the given user: every query `fn` makes through `db` (directly or in the services it
 * calls) runs as `app_runtime`, and RLS lets it see and change only that user's rows. For the web paths of a signed-in
 * user. Server-only tables (checkout, idempotency, AI budget...) are not reachable from inside it: keep those flows
 * outside, or use `serviceDb`.
 */
export const runAsUser = <T>(userId: string, fn: () => Promise<T>) => runAs("app_runtime", userId, fn);

/**
 * The same for the Telegram bot and the per-user Trigger.dev tasks: runs as `app_bot`, which can also write the user's
 * `applied_updates` and chat state. `userId` must come from the server (the chat's link, the session's owner), never
 * from the message. The `messages` log and the AI budget stay with `serviceDb`.
 */
export const runAsBot = <T>(userId: string, fn: () => Promise<T>) => runAs("app_bot", userId, fn);

/** The database: the user-scoped one inside runAsUser and runAsBot, the owner one (serviceDb) everywhere else. */
export const db: typeof serviceDb = new Proxy(serviceDb, {
  get(owner, prop) {
    const current = userDbs.getStore() ?? owner;
    const value = Reflect.get(current, prop, current);
    return typeof value === "function" ? value.bind(current) : value;
  },
});

export * from "./schema";
