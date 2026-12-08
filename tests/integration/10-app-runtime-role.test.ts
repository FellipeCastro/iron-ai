import { neon } from "@neondatabase/serverless";
import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, runAsUser, sessions, stripeEvents } from "@/db";
import { createSession, createUser } from "./helpers/factories";

// F-03: a role `app_runtime` (runtime do app) pode ler/escrever dados, mas não altera schema nem ignora RLS.
describe("role app_runtime", () => {
  const sql = () => neon(process.env.DATABASE_URL!);

  it("existe e não tem superuser, BYPASSRLS, CREATEDB nem CREATEROLE", async () => {
    const [role] = await sql()`
      select rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolcanlogin from pg_roles where rolname = 'app_runtime'`;
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false, rolcreatedb: false, rolcreaterole: false, rolcanlogin: true });
  });

  // N-4: grants = exatamente o que as policies de 0009 liberam. Tabela nova sem entrada aqui falha o teste,
  // forçando a decidir o acesso da role em vez de herdá-lo. `users` só tem UPDATE por coluna (0010).
  const GRANTS: Record<string, string> = {
    users: "S",
    subscriptions: "S",
    telegram_links: "SD",
    link_tokens: "SI",
    messages: "S",
    reminder_log: "S",
    report_log: "S",
    usage_counters: "S",
    ai_usage_user: "S",
    ai_usage: "",
    // Sem acesso para app_runtime de propósito: lib/limits/ e o registro de séries do bot (lib/services/workout/)
    // rodam fora de runAsUser, como owner. Não afrouxe este grant para fazer um caminho web funcionar: mantenha esse
    // caminho fora de runAsUser.
    ai_reservations: "",
    applied_updates: "",
    // Idempotência de pagamentos: escritas só do servidor (webhook do Stripe, startCheckoutAction).
    stripe_events: "",
    idempotent_requests: "",
    checkout_slots: "",
    duplicate_cleanups: "",
    // Contas apagadas: só o servidor (exclusão de conta, webhooks da Clerk) lê e grava.
    deleted_clerk_users: "",
    // E-mails de recuperação de carrinho: só a task cart-recovery (servidor) grava e lê.
    email_log: "",
    exercises: "SIUD",
    routines: "SIUD",
    routine_days: "SIUD",
    routine_exercises: "SIUD",
    sessions: "SIUD",
    set_entries: "SIUD",
    set_targets: "SIUD",
    set_position_removals: "SI",
  };

  it("tem em cada tabela só os privilégios que as policies usam (sem grants herdados)", async () => {
    const rows = await sql()`
      select c.relname as name,
        has_table_privilege('app_runtime', c.oid, 'SELECT') as s,
        has_table_privilege('app_runtime', c.oid, 'INSERT') as i,
        has_table_privilege('app_runtime', c.oid, 'UPDATE') as u,
        has_table_privilege('app_runtime', c.oid, 'DELETE') as d,
        has_table_privilege('app_runtime', c.oid, 'TRUNCATE') as trunc,
        has_table_privilege('app_runtime', c.oid, 'REFERENCES') as refs,
        has_table_privilege('app_runtime', c.oid, 'TRIGGER') as trig
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'`;
    expect(rows.map((r) => r.name).sort()).toEqual(Object.keys(GRANTS).sort());
    for (const r of rows) {
      const got = `${r.s ? "S" : ""}${r.i ? "I" : ""}${r.u ? "U" : ""}${r.d ? "D" : ""}`;
      expect(got, r.name).toBe(GRANTS[r.name as string]);
      expect(r, r.name).toMatchObject({ trunc: false, refs: false, trig: false });
    }
  });

  it("tabelas criadas no futuro não herdam acesso (default privileges)", async () => {
    const [{ n }] = await sql()`
      select count(*)::int as n from pg_default_acl d
      join pg_namespace ns on ns.oid = d.defaclnamespace
      cross join lateral aclexplode(d.defaclacl) a
      join pg_roles r on r.oid = a.grantee
      where ns.nspname = 'public' and d.defaclobjtype = 'r' and r.rolname = 'app_runtime'`;
    expect(n).toBe(0);
  });

  it("users: UPDATE só nas colunas de configuração, nunca nas sensíveis", async () => {
    const rows = await sql()`
      select a.attname as col, has_column_privilege('app_runtime', 'public.users', a.attname, 'UPDATE') as upd
      from pg_attribute a
      where a.attrelid = 'public.users'::regclass and a.attnum > 0 and not a.attisdropped`;
    const writable = rows.filter((r) => r.upd).map((r) => r.col).sort();
    expect(writable).toEqual(["reminder_time", "timezone", "training_days", "updated_at", "weight_increment_kg"]);
  });

  it("não cria objetos em public nem acessa o histórico de migrations", async () => {
    const [priv] = await sql()`
      select has_schema_privilege('app_runtime', 'public', 'CREATE') as create_public,
             has_schema_privilege('app_runtime', 'drizzle', 'USAGE') as use_drizzle`;
    expect(priv).toEqual({ create_public: false, use_drizzle: false });
  });
});

// O app web roda as consultas do usuário logado dentro de runAsUser (db/client.ts): cada uma vira uma transação como
// `app_runtime` com `app.user_id` definido, e as policies de 0009 passam a valer mesmo sem filtro por user_id.
describe("runAsUser: o app web sob RLS", () => {
  it("lê só as linhas do próprio usuário, mesmo numa consulta sem filtro", async () => {
    const a = await createUser();
    const b = await createUser();
    await createSession(a.id);
    await createSession(b.id);

    const seen = await runAsUser(a.id, () => db.select().from(sessions));

    expect(seen.map((s) => s.userId)).toEqual([a.id]);
    // Fora de runAsUser, a conexão é a do servidor (owner) e vê tudo.
    expect(await db.select().from(sessions)).toHaveLength(2);
  });

  it("não altera nem apaga linhas de outro usuário", async () => {
    const a = await createUser();
    const b = await createUser();
    const other = await createSession(b.id);

    const updated = await runAsUser(a.id, () => db.update(sessions).set({ endedAt: new Date() }).where(eq(sessions.id, other.id)).returning());
    const deleted = await runAsUser(a.id, () => db.delete(sessions).where(eq(sessions.id, other.id)).returning());

    expect(updated).toHaveLength(0);
    expect(deleted).toHaveLength(0);
    expect(await db.select().from(sessions).where(eq(sessions.id, other.id))).toHaveLength(1);
  });

  it("não grava uma linha em nome de outro usuário (WITH CHECK)", async () => {
    const a = await createUser();
    const b = await createUser();

    await expect(runAsUser(a.id, () => db.insert(sessions).values({ userId: b.id, startedAt: new Date() }))).rejects.toThrow();
    expect(await db.select().from(sessions)).toHaveLength(0);
  });

  it("db.batch também roda como o usuário, numa transação só", async () => {
    const a = await createUser();
    const b = await createUser();
    await createSession(b.id);

    const [inserted, all] = await runAsUser(a.id, () =>
      db.batch([db.insert(sessions).values({ userId: a.id, startedAt: new Date() }).returning(), db.select().from(sessions)]),
    );

    expect(inserted).toHaveLength(1);
    expect(all.map((s) => s.userId)).toEqual([a.id]);
  });

  it("tabelas só do servidor ficam fora de alcance", async () => {
    const a = await createUser();

    // O drizzle embrulha o erro do Postgres ("Failed query: ..."); o motivo fica em `cause`.
    await expect(runAsUser(a.id, () => db.select().from(stripeEvents))).rejects.toMatchObject({
      cause: expect.objectContaining({ message: expect.stringMatching(/permission denied/) }),
    });
  });

  it("usuários diferentes em paralelo não se misturam", async () => {
    const a = await createUser();
    const b = await createUser();
    await createSession(a.id);
    await createSession(b.id);

    const [seenA, seenB] = await Promise.all([
      runAsUser(a.id, () => db.select().from(sessions)),
      runAsUser(b.id, () => db.select().from(sessions)),
    ]);

    expect(seenA.map((s) => s.userId)).toEqual([a.id]);
    expect(seenB.map((s) => s.userId)).toEqual([b.id]);
  });
});
