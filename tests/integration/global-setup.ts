import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import { migrate } from "drizzle-orm/neon-http/migrator";
import { assertNotCiDatabase, assertTestDatabase, loadTestEnv } from "./env";

// Descreve um erro sem tocar em `.stack`: o vite 8 instala um `prepareStackTrace` que às vezes quebra
// (`code.charCodeAt is not a function`) ao mapear o stack, e o vitest então mostra só "No test files found"
// seguido desse crash, escondendo a causa real.
function describeError(err: unknown, depth = 0): string {
  if (!(err instanceof Error)) return String(err);
  const code = (err as { code?: unknown }).code;
  const line = `${err.name}${code ? ` [${String(code)}]` : ""}: ${err.message}`;
  if (err.cause && depth < 5) return `${line}\n  caused by: ${describeError(err.cause, depth + 1)}`;
  return line;
}

// Roda uma vez antes da suíte: confirma que o banco é o de teste e aplica as migrations.
// Usa o migrator do drizzle direto (e não `drizzle-kit migrate`) porque o drizzle-kit lê o `.env`.
export default async function setup() {
  try {
    await prepareDatabase();
  } catch (err) {
    console.error(`\n[global-setup] falhou: ${describeError(err)}\n`);
    throw err;
  }
}

async function prepareDatabase() {
  const env = loadTestEnv();
  assertTestDatabase(env.DATABASE_URL, env.TEST_DB_HOST);
  assertNotCiDatabase(env);
  const sql = neon(env.DATABASE_URL);

  // A branch de teste é descartável (o CI tem a sua; a execução local usa outra) e compartilhada entre branches do git:
  // o histórico de migrations dela pode
  // divergir do `_journal.json` atual (migrations regeneradas, execução interrompida, `db:push`). O migrator do drizzle
  // só compara o timestamp da última migration aplicada e tenta recriar tabelas que já existem
  // (`relation "applied_updates" already exists`). Por isso o schema é recriado do zero a cada execução.
  await sql`drop schema if exists drizzle cascade`;
  await sql`drop schema if exists public cascade`;
  await sql`create schema public`;

  await migrate(drizzle({ client: sql }), { migrationsFolder: "./drizzle" });
}
