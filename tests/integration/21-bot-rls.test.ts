import { neon } from "@neondatabase/serverless";
import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aiUsage, appliedUpdates, db, messages, runAsBot, sessions, setEntries, setTargets, telegramLinks, users } from "@/db";
import { handleUpdate } from "@/lib/bot/handle-update";
import { reserveAiBudget } from "@/lib/limits";
import { closeInactiveSession } from "@/trigger/close-session";
import { rebuildTargetsTask } from "@/trigger/rebuild-targets";
import { reports } from "@/trigger/reports";
import { tick } from "@/trigger/tick";
import { createExercise, createSession, createSet, createSubscribedUser, createUser, linkTelegram } from "./helpers/factories";
import { track } from "./helpers/in-flight";
import { openaiState } from "./helpers/mocks";
import { telegramCallbackUpdate, telegramTextUpdate } from "./helpers/requests";
import { runTask } from "./helpers/tasks";

// O bot e as tasks por usuário rodam dentro de runAsBot (db/client.ts): a role `app_bot` herda as policies da
// `app_runtime` (0009) e soma só o que o bot precisa (0033).

/** Com que role e em nome de quem o código de negócio falou com o banco, anotado de dentro dele. */
const probes = vi.hoisted(() => [] as { role: string; userId: string | null; sees: string[] }[]);

async function probe() {
  const client = await import("@/db/client");
  const res = await client.db.execute(sql`select current_user::text as role, app_user_id()::text as user_id`);
  const { role, user_id } = res.rows[0] as { role: string; user_id: string | null };
  // De propósito sem filtro: é o `where user_id` esquecido que o RLS precisa segurar.
  const seen = await client.db.select({ id: client.users.id }).from(client.users);
  probes.push({ role, userId: user_id, sees: seen.map((u) => u.id) });
}

vi.mock("@/lib/services/routine", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/services/routine")>();
  return { ...real, loadRoutine: async (userId: string) => (await probe(), real.loadRoutine(userId)) };
});
vi.mock("@/lib/services/workout", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/services/workout")>();
  return { ...real, rebuildTargets: async (...args: Parameters<typeof real.rebuildTargets>) => (await probe(), real.rebuildTargets(...args)) };
});
vi.mock("@/lib/services/reports", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/services/reports")>();
  return { ...real, periodReportText: async (...args: Parameters<typeof real.periodReportText>) => (await probe(), real.periodReportText(...args)) };
});

beforeEach(() => {
  probes.length = 0;
  vi.stubEnv("FAST_PATH", "off");
});

const owner = () => neon(process.env.DATABASE_URL!);
const denied = { cause: expect.objectContaining({ message: expect.stringMatching(/permission denied|row-level security/) }) };
const opts = { isLastAttempt: true, log: vi.fn(), report: vi.fn() };
const handle = (update: unknown) => track(handleUpdate(update as never, opts));

const logIntent = (exercise: string, weight: number, reps: number) => ({
  intent: { type: "log_sets", groups: [{ exercise, exercise_named: true, weight_kg: weight, reps, sets: 1, set_number: null }] },
  confidence: 1,
});

/** Todo acesso anotado foi como `app_bot`, em nome deste usuário, e só enxergou a conta dele. */
const expectOnlyAs = (userId: string) => {
  expect(probes.length).toBeGreaterThan(0);
  for (const p of probes) expect(p).toEqual({ role: "app_bot", userId, sees: [userId] });
};

describe("role app_bot", () => {
  it("não faz login, não ignora RLS e herda da app_runtime", async () => {
    const [role] = await owner()`
      select rolsuper, rolbypassrls, rolcreatedb, rolcreaterole, rolcanlogin, pg_has_role('app_bot', 'app_runtime', 'USAGE') as inherits
      from pg_roles where rolname = 'app_bot'`;
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false, rolcreatedb: false, rolcreaterole: false, rolcanlogin: false, inherits: true });
  });

  it("além da app_runtime, só ganha applied_updates e o passo da conversa em telegram_links", async () => {
    const extras = await owner()`
      select c.relname || '.' || a.attname || ':' || p.priv as extra
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
      join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped
      cross join (values ('SELECT'), ('INSERT'), ('UPDATE')) as p(priv)
      where c.relkind = 'r'
        and has_column_privilege('app_bot', c.oid, a.attnum, p.priv) and not has_column_privilege('app_runtime', c.oid, a.attnum, p.priv)`;
    const columns = ["update_id", "user_id", "session_id", "exercise_ids", "created_at", "finalized_at"];
    expect(extras.map((r) => r.extra).sort()).toEqual(
      [
        ...columns.flatMap((c) => [`applied_updates.${c}:SELECT`, `applied_updates.${c}:INSERT`]),
        "applied_updates.finalized_at:UPDATE",
        "telegram_links.chat_state:UPDATE",
      ].sort(),
    );
    const deletes = await owner()`
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
      where c.relkind = 'r' and has_table_privilege('app_bot', c.oid, 'DELETE') and not has_table_privilege('app_runtime', c.oid, 'DELETE')`;
    expect(deletes).toEqual([]);
  });
});

describe("runAsBot", () => {
  it("consulta sem filtro só enxerga o próprio usuário, também com dois usuários em paralelo", async () => {
    const [a, b] = [await createUser(), await createUser()];
    await createSession(a.id);
    await createSession(b.id);

    const read = (id: string) => runAsBot(id, () => db.select({ userId: sessions.userId }).from(sessions));
    const [seenA, seenB] = await Promise.all([read(a.id), read(b.id)]);

    expect(seenA).toEqual([{ userId: a.id }]);
    expect(seenB).toEqual([{ userId: b.id }]);
  });

  it("applied_updates: lê, cria e finaliza só as próprias marcas, e nunca troca o dono", async () => {
    const [a, b] = [await createUser(), await createUser()];
    await db.insert(appliedUpdates).values({ updateId: 1, userId: b.id, exerciseIds: [] });

    expect(await runAsBot(a.id, () => db.select().from(appliedUpdates))).toEqual([]);
    expect(await runAsBot(a.id, () => db.update(appliedUpdates).set({ finalizedAt: new Date() }).returning())).toEqual([]);
    await expect(runAsBot(a.id, () => db.insert(appliedUpdates).values({ updateId: 2, userId: b.id, exerciseIds: [] }))).rejects.toMatchObject(denied);

    expect(await runAsBot(a.id, () => db.insert(appliedUpdates).values({ updateId: 3, userId: a.id, exerciseIds: [] }).returning())).toHaveLength(1);
    expect(await runAsBot(a.id, () => db.update(appliedUpdates).set({ finalizedAt: new Date() }).returning())).toMatchObject([{ updateId: 3 }]);
    await expect(runAsBot(a.id, () => db.update(appliedUpdates).set({ userId: b.id }))).rejects.toMatchObject(denied);
  });

  it("telegram_links: grava o passo da conversa só no próprio vínculo, sem mudar o chat", async () => {
    const [a, b] = [await createUser(), await createUser()];
    await linkTelegram(a.id, 71);
    await linkTelegram(b.id, 72);

    await runAsBot(a.id, async () => void (await db.update(telegramLinks).set({ chatState: { pending: null } })));
    await expect(runAsBot(a.id, () => db.update(telegramLinks).set({ chatId: 99 }).where(eq(telegramLinks.userId, a.id)))).rejects.toMatchObject(denied);

    const rows = await db.select({ chatId: telegramLinks.chatId, chatState: telegramLinks.chatState }).from(telegramLinks).orderBy(telegramLinks.chatId);
    expect(rows).toEqual([{ chatId: 71, chatState: { pending: null } }, { chatId: 72, chatState: null }]);
  });

  it("não grava em messages nem no gasto de IA, e o orçamento segue funcionando chamado de dentro dele", async () => {
    const a = await createUser();
    await expect(runAsBot(a.id, () => db.insert(messages).values({ updateId: 1, userId: a.id }))).rejects.toMatchObject(denied);
    await expect(runAsBot(a.id, () => db.select().from(aiUsage))).rejects.toMatchObject(denied);

    expect(await runAsBot(a.id, () => reserveAiBudget(a.id, 0.001))).toMatchObject({ userId: a.id, usd: 0.001 });
  });
});

describe("o bot e as tasks por usuário rodam como app_bot", () => {
  it("mensagem de texto: registra a série, recalcula a meta e fecha o update", async () => {
    const { user } = await createSubscribedUser("active");
    await createUser();
    await linkTelegram(user.id, 81);
    await createExercise({ name: "Supino reto", aliases: ["supino"] });
    openaiState.parsed = logIntent("supino", 50, 10);

    const update = telegramTextUpdate(81, "supino 10 reps com 50kg");
    expect(await handle(update)).toMatchObject({ status: "processed", intent: "log_sets" });

    expectOnlyAs(user.id);
    expect(await db.select().from(setEntries)).toMatchObject([{ weight: 50, reps: 10 }]);
    expect(await db.select().from(setTargets)).toHaveLength(1);
    expect((await db.select().from(appliedUpdates))[0]).toMatchObject({ userId: user.id, finalizedAt: expect.any(Date) });
    expect((await db.select().from(messages))[0]).toMatchObject({ status: "processed", repliesSent: 1 });

    // Entrega repetida do mesmo update: nada é gravado de novo.
    expect(await handle(update)).toMatchObject({ status: "duplicate" });
    expect(await db.select().from(setEntries)).toHaveLength(1);
  });

  it("dois usuários ao mesmo tempo: cada série vai para a conta certa", async () => {
    const supino = await createExercise({ name: "Supino reto", aliases: ["supino"] });
    const [a, b] = [(await createSubscribedUser("active")).user, (await createSubscribedUser("active")).user];
    await linkTelegram(a.id, 82);
    await linkTelegram(b.id, 83);
    openaiState.parsed = logIntent("supino", 50, 10);

    const results = await Promise.all([handle(telegramTextUpdate(82, "supino 10 reps com 50kg")), handle(telegramTextUpdate(83, "supino 10 reps com 50kg"))]);

    expect(results.map((r) => r.status)).toEqual(["processed", "processed"]);
    for (const p of probes) expect(p).toEqual({ role: "app_bot", userId: p.userId, sees: [p.userId] });
    expect(new Set(probes.map((p) => p.userId))).toEqual(new Set([a.id, b.id]));
    const rows = await db.select({ userId: sessions.userId, exerciseId: setEntries.exerciseId }).from(setEntries).innerJoin(sessions, eq(sessions.id, setEntries.sessionId));
    expect(rows.map((r) => r.userId).sort()).toEqual([a.id, b.id].sort());
    expect(rows.every((r) => r.exerciseId === supino.id)).toBe(true);
  });

  it("toque em botão", async () => {
    const { user } = await createSubscribedUser("active");
    await createUser();
    await linkTelegram(user.id, 84);

    expect(await handle(telegramCallbackUpdate(84, "ok:antigo"))).toMatchObject({ status: "processed", kind: "callback" });

    expectOnlyAs(user.id);
  });

  it("fechamento por inatividade: fecha, avisa e guarda a pergunta da duração", async () => {
    const { user } = await createSubscribedUser("active");
    await createUser();
    await linkTelegram(user.id, 85);
    const session = await createSession(user.id, { open: true, startedAt: new Date(Date.now() - 3 * 3_600_000) });
    await createSet(session.id, (await createExercise()).id);

    expect(await runTask(closeInactiveSession, { sessionId: session.id })).toEqual({ closed: true, notified: true });

    expectOnlyAs(user.id);
    expect((await db.select().from(sessions))[0]).toMatchObject({ closeReason: "inactive", summarySentAt: expect.any(Date) });
    expect((await db.select().from(telegramLinks))[0].chatState).toMatchObject({ pending: { kind: "duration", sessionId: session.id } });
  });

  it("recálculo de metas em segundo plano", async () => {
    const user = await createUser();
    await createUser();
    const exercise = await createExercise();
    await createSet((await createSession(user.id)).id, exercise.id);

    expect(await runTask(rebuildTargetsTask, { userId: user.id, exerciseIds: [exercise.id] })).toEqual({ rebuilt: true });

    expectOnlyAs(user.id);
    expect(await db.select().from(setTargets)).toMatchObject([{ userId: user.id, exerciseId: exercise.id }]);
  });

  it("lembrete e relatório semanal: cada envio lê só os dados do destinatário", async () => {
    // Domingo, 18h em UTC.
    const sunday = new Date("2026-03-08T18:00:00Z");
    const settings = { timezone: "UTC", trainingDays: [7], reminderTime: "18:00" };
    const ids: string[] = [];
    for (const chat of [86, 87]) {
      const { user } = await createSubscribedUser("active", settings);
      await linkTelegram(user.id, chat);
      ids.push(user.id);
    }

    expect(await runTask(tick, { timestamp: sunday })).toMatchObject({ reminders: { sent: 2, failed: 0 } });
    expect(await runTask(reports, { timestamp: sunday })).toMatchObject({ failed: 0 });

    expect(probes.length).toBeGreaterThanOrEqual(4);
    for (const p of probes) expect(p).toEqual({ role: "app_bot", userId: p.userId, sees: [p.userId] });
    expect(new Set(probes.map((p) => p.userId))).toEqual(new Set(ids));
    expect(await db.select().from(users)).toHaveLength(2);
  });
});
