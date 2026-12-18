import { neon } from "@neondatabase/serverless";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db, reminderLog, reportLog } from "@/db";
import { reports } from "@/trigger/reports";
import { tick } from "@/trigger/tick";
import { createExercise, createSession, createSet, createSubscription, createUser, linkTelegram } from "./helpers/factories";
import { telegramCalls } from "./helpers/mocks";
import { runTask } from "./helpers/tasks";

// Domingo, 8/3/2026, 18h em UTC: hora do lembrete e do relatório semanal.
const SUNDAY = new Date("2026-03-08T18:00:00Z");
const THURSDAY = new Date("2026-03-05T15:00:00Z");
const later = (minutes: number) => new Date(SUNDAY.getTime() + minutes * 60_000);

/** Usuário que treinou `sets` séries de `muscleGroup` na quinta e ainda não treinou no domingo. */
async function person(chatId: number, muscleGroup: "peito" | "costas", sets: number) {
  const user = await createUser({ timezone: "UTC", trainingDays: [7], reminderTime: "18:00" });
  await createSubscription(user.id);
  await linkTelegram(user.id, chatId);
  const session = await createSession(user.id, { startedAt: THURSDAY });
  const exercise = await createExercise({ muscleGroup });
  for (let i = 1; i <= sets; i++) await createSet(session.id, exercise.id, { setPosition: i, createdAt: THURSDAY });
}
afterEach(() => void vi.unstubAllEnvs());

const sent = () => telegramCalls.filter((c) => c.method === "sendMessage");

describe("configuração de envio ausente", () => {
  it("quando falta o token do bot, então nada saiu e a próxima execução envia o lembrete e o relatório", async () => {
    await person(91, "peito", 1);
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "");
    expect(await runTask(tick, { timestamp: SUNDAY })).toMatchObject({ reminders: { sent: 0, failed: 1 } });
    expect(await runTask(reports, { timestamp: SUNDAY })).toMatchObject({ sent: 0 });
    expect(await db.select().from(reminderLog)).toEqual([]);
    expect(await db.select().from(reportLog)).toEqual([]);

    vi.unstubAllEnvs();
    expect(await runTask(tick, { timestamp: later(15) })).toMatchObject({ reminders: { sent: 1 } });
    await runTask(reports, { timestamp: later(60) });
    expect(sent().filter((c) => String(c.body.text).includes("Resumo da semana"))).toHaveLength(1);
  });
});

describe("cada pessoa recebe só o próprio relatório", () => {
  it("quando duas pessoas treinaram coisas diferentes, então cada chat recebe o resumo do dono", async () => {
    await person(92, "peito", 1);
    await person(93, "costas", 3);

    expect(await runTask(tick, { timestamp: SUNDAY })).toMatchObject({ reminders: { sent: 2, failed: 0 } });
    await runTask(reports, { timestamp: SUNDAY });

    const weekly = (chatId: number) => sent().filter((c) => c.body.chat_id === chatId && String(c.body.text).includes("Resumo da semana")).map((c) => String(c.body.text));
    expect([weekly(92).length, weekly(93).length]).toEqual([1, 1]);
    expect(weekly(92)[0]).toContain("1 treino · 1 série\n");
    expect(weekly(92)[0]).toMatch(/Peito<\/b>: 1 série/);
    expect(weekly(92)[0]).not.toMatch(/Costas<\/b>: \d/);
    expect(weekly(93)[0]).toContain("1 treino · 3 séries");
    expect(weekly(93)[0]).toMatch(/Costas<\/b>: 3 séries/);
    expect(weekly(93)[0]).not.toMatch(/Peito<\/b>: \d/);
  });
});

describe("role app_bot", () => {
  it("não pode TRUNCATE (que ignora o RLS) nem DELETE além do que a app_runtime pode", async () => {
    const extras = await neon(process.env.DATABASE_URL!)`
      select c.relname || ':' || p.priv as extra
      from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
      cross join (values ('DELETE'), ('TRUNCATE')) as p(priv)
      where c.relkind = 'r' and has_table_privilege('app_bot', c.oid, p.priv) and not has_table_privilege('app_runtime', c.oid, p.priv)`;
    expect(extras).toEqual([]);
  });
});
