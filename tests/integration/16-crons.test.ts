import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { aiReservations, aiUsage, aiUsageUser, db, idempotentRequests, linkTokens, messages, reminderLog, reportLog, stripeEvents, usageCounters } from "@/db";
import { reserveAiBudget } from "@/lib/limits";
import { purge } from "@/trigger/purge";
import { releaseReservations } from "@/trigger/release-reservations";
import { reports } from "@/trigger/reports";
import { tick } from "@/trigger/tick";
import { createExercise, createSession, createSet, createUser, linkTelegram } from "./helpers/factories";
import { telegramCalls, telegramState } from "./helpers/mocks";
import { runTask } from "./helpers/tasks";

// Os crons do Trigger.dev rodam aqui pelo `run`, contra o banco real (sem o worker). O horário vem do payload,
// como no Trigger (`payload.timestamp`).

const DAY = 86_400_000;
const daysAgo = (n: number, now = Date.now()) => new Date(now - n * DAY);
const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const sentTo = (chatId: number) => telegramCalls.filter((c) => c.method === "sendMessage" && c.body.chat_id === chatId);

describe("purge (retenção diária)", () => {
  it("quando roda, então apaga só o que passou do prazo de cada tabela", async () => {
    const now = Date.now();
    const user = await createUser();

    await db.insert(messages).values([
      { updateId: 1, userId: user.id, rawText: "velha", createdAt: daysAgo(31, now) },
      { updateId: 2, userId: user.id, rawText: "nova", createdAt: daysAgo(29, now) },
    ]);
    await db.insert(linkTokens).values([
      { tokenHash: "expirado", userId: user.id, expiresAt: daysAgo(2, now) },
      { tokenHash: "usado", userId: user.id, expiresAt: new Date(now - 60_000), usedAt: new Date(now - 5 * 60_000) },
      { tokenHash: "valido", userId: user.id, expiresAt: new Date(now + DAY) },
    ]);
    await db.insert(usageCounters).values([
      { userId: user.id, date: isoDate(daysAgo(91, now)), count: 1 },
      { userId: user.id, date: isoDate(daysAgo(89, now)), count: 1 },
    ]);
    await db.insert(reminderLog).values([
      { userId: user.id, date: isoDate(daysAgo(91, now)) },
      { userId: user.id, date: isoDate(daysAgo(89, now)) },
    ]);
    await db.insert(reportLog).values([
      { userId: user.id, kind: "week", period: isoDate(daysAgo(91, now)) },
      { userId: user.id, kind: "week", period: isoDate(daysAgo(89, now)) },
    ]);
    await db.insert(stripeEvents).values([
      { eventId: "evt_old", type: "x", receivedAt: daysAgo(91, now) },
      { eventId: "evt_new", type: "x", receivedAt: daysAgo(89, now) },
    ]);
    await db.insert(idempotentRequests).values([
      { userId: user.id, scope: "checkout", key: randomUUID(), fingerprint: "a", createdAt: daysAgo(2, now) },
      { userId: user.id, scope: "checkout", key: randomUUID(), fingerprint: "b", createdAt: new Date(now) },
    ]);

    const result = await runTask(purge, { timestamp: new Date(now) });

    expect(result).toEqual({ messages: 1, linkTokens: 2, usageCounters: 1, reminderLog: 1, reportLog: 1, stripeEvents: 1, idempotentRequests: 1 });
    expect((await db.select().from(messages)).map((m) => m.rawText)).toEqual(["nova"]);
    expect((await db.select().from(linkTokens)).map((t) => t.tokenHash)).toEqual(["valido"]);
    expect(await db.select().from(usageCounters)).toHaveLength(1);
    expect(await db.select().from(reminderLog)).toHaveLength(1);
    expect(await db.select().from(reportLog)).toHaveLength(1);
    expect((await db.select().from(stripeEvents)).map((e) => e.eventId)).toEqual(["evt_new"]);
    expect(await db.select().from(idempotentRequests)).toHaveLength(1);
  });

  it("quando o token do Telegram foi usado mas ainda não venceu, então fica: ele conta no limite de links", async () => {
    const now = Date.now();
    const user = await createUser();
    await db.insert(linkTokens).values({ tokenHash: "usado-valido", userId: user.id, expiresAt: new Date(now + 10 * 60_000), usedAt: new Date(now) });

    expect(await runTask(purge, { timestamp: new Date(now) })).toMatchObject({ linkTokens: 0 });

    expect(await db.select().from(linkTokens)).toHaveLength(1);
  });

  it("quando roda 2 vezes, então a segunda não apaga nada", async () => {
    const user = await createUser();
    await db.insert(messages).values({ updateId: 1, userId: user.id, createdAt: daysAgo(31) });

    await runTask(purge, { timestamp: new Date() });
    const second = await runTask(purge, { timestamp: new Date() });

    expect(second).toMatchObject({ messages: 0, linkTokens: 0 });
  });
});

describe("release-reservations (varredura de reservas de IA presas)", () => {
  const costs = async (userId: string) => ({
    global: Number((await db.select().from(aiUsage))[0]?.costUsd ?? 0),
    user: Number((await db.select().from(aiUsageUser).where(eq(aiUsageUser.userId, userId)))[0]?.costUsd ?? 0),
  });

  it("quando uma reserva aberta ficou velha, então é liberada e o custo volta; uma recente fica", async () => {
    const user = await createUser();
    const stale = await reserveAiBudget(user.id, 0.01);
    const fresh = await reserveAiBudget(user.id, 0.02);
    await db.update(aiReservations).set({ createdAt: new Date(Date.now() - 31 * 60_000) }).where(eq(aiReservations.id, stale.id));
    expect(await costs(user.id)).toEqual({ global: 0.03, user: 0.03 });

    expect(await runTask(releaseReservations, { timestamp: new Date() })).toEqual({ released: 1 });

    expect(await costs(user.id)).toEqual({ global: 0.02, user: 0.02 });
    const rows = await db.select().from(aiReservations);
    expect(rows.find((r) => r.id === stale.id)?.closedAt).not.toBeNull();
    expect(rows.find((r) => r.id === fresh.id)?.closedAt).toBeNull();
  });

  it("quando roda de novo, então não devolve o mesmo valor 2 vezes", async () => {
    const user = await createUser();
    const stale = await reserveAiBudget(user.id, 0.01);
    await db.update(aiReservations).set({ createdAt: new Date(Date.now() - 31 * 60_000) }).where(eq(aiReservations.id, stale.id));

    await runTask(releaseReservations, { timestamp: new Date() });
    expect(await runTask(releaseReservations, { timestamp: new Date() })).toEqual({ released: 0 });
    expect(await costs(user.id)).toEqual({ global: 0, user: 0 });
  });
});

// Domingo, 29/11/2026, 18:30 em São Paulo (UTC-3): hora do relatório semanal (não é o 1º domingo do mês).
const SUNDAY_EVENING = new Date("2026-11-29T21:30:00Z");
// Sexta da mesma semana: uma série aqui entra no relatório.
const FRIDAY = new Date("2026-11-27T15:00:00Z");

async function trainedUser(overrides: Parameters<typeof createUser>[0] = {}) {
  const user = await createUser({ complimentary: true, ...overrides });
  const link = await linkTelegram(user.id);
  const session = await createSession(user.id, { startedAt: FRIDAY });
  await createSet(session.id, (await createExercise()).id, { createdAt: FRIDAY });
  return { user, chatId: link.chatId };
}

describe("periodic-reports (relatório semanal)", () => {
  it("quando é domingo à noite e o usuário treinou na semana, então envia 1 relatório e grava o report_log", async () => {
    const { user, chatId } = await trainedUser();

    expect(await runTask(reports, { timestamp: SUNDAY_EVENING })).toMatchObject({ sent: 1, failed: 0 });

    expect(sentTo(chatId)).toHaveLength(1);
    expect(await db.select().from(reportLog).where(eq(reportLog.userId, user.id))).toEqual([expect.objectContaining({ kind: "week" })]);
  });

  it("quando roda de novo na mesma noite, então não reenvia", async () => {
    const { chatId } = await trainedUser();

    await runTask(reports, { timestamp: SUNDAY_EVENING });
    expect(await runTask(reports, { timestamp: new Date(SUNDAY_EVENING.getTime() + 3_600_000) })).toMatchObject({ sent: 0 });
    expect(sentTo(chatId)).toHaveLength(1);
  });

  it("quando o usuário não tem acesso (sem assinatura nem cortesia), então não envia", async () => {
    const { chatId } = await trainedUser({ complimentary: false });

    expect(await runTask(reports, { timestamp: SUNDAY_EVENING })).toMatchObject({ sent: 0 });
    expect(sentTo(chatId)).toHaveLength(0);
  });

  it("quando o Telegram falha, então libera o report_log e a próxima execução envia", async () => {
    const { user, chatId } = await trainedUser();
    telegramState.fail.set("sendMessage", { code: 500, description: "Internal Server Error" });

    expect(await runTask(reports, { timestamp: SUNDAY_EVENING })).toMatchObject({ sent: 0, failed: 1 });
    expect(await db.select().from(reportLog).where(eq(reportLog.userId, user.id))).toHaveLength(0);

    telegramState.fail.clear();
    expect(await runTask(reports, { timestamp: new Date(SUNDAY_EVENING.getTime() + 3_600_000) })).toMatchObject({ sent: 1 });
    expect(sentTo(chatId).length).toBeGreaterThanOrEqual(1);
  });

  it("quando o usuário bloqueou o bot, então mantém o report_log e não tenta de novo", async () => {
    const { user } = await trainedUser();
    telegramState.fail.set("sendMessage", { code: 403, description: "Forbidden: bot was blocked by the user" });

    expect(await runTask(reports, { timestamp: SUNDAY_EVENING })).toMatchObject({ blocked: 1 });
    expect(await db.select().from(reportLog).where(eq(reportLog.userId, user.id))).toHaveLength(1);
  });
});

// Domingo, 29/11/2026, 18:40 em São Paulo: 20 min depois do horário do lembrete de um treino às 19:00.
const BEFORE_TRAINING = new Date("2026-11-29T21:40:00Z");

async function reminderUser(overrides: Parameters<typeof createUser>[0] = {}) {
  const user = await createUser({ complimentary: true, reminderTime: "19:00", trainingDays: [7], ...overrides });
  const link = await linkTelegram(user.id);
  return { user, chatId: link.chatId };
}

describe("tick (lembretes de treino)", () => {
  it("quando é dia de treino e está na janela do lembrete, então envia 1 vez e grava o reminder_log", async () => {
    const { user, chatId } = await reminderUser();

    expect(await runTask(tick, { timestamp: BEFORE_TRAINING })).toMatchObject({ reminders: { sent: 1, failed: 0 } });

    expect(sentTo(chatId)).toHaveLength(1);
    expect(await db.select().from(reminderLog).where(and(eq(reminderLog.userId, user.id), eq(reminderLog.date, "2026-11-29")))).toHaveLength(1);
  });

  it("quando o tick roda de novo 15 min depois, então não reenvia", async () => {
    const { chatId } = await reminderUser();

    await runTask(tick, { timestamp: BEFORE_TRAINING });
    await runTask(tick, { timestamp: new Date(BEFORE_TRAINING.getTime() + 15 * 60_000) });

    expect(sentTo(chatId)).toHaveLength(1);
  });

  it("quando não é dia de treino, então não envia", async () => {
    const { chatId } = await reminderUser({ trainingDays: [1] });

    await runTask(tick, { timestamp: BEFORE_TRAINING });
    expect(sentTo(chatId)).toHaveLength(0);
  });

  it("quando o usuário não tem acesso, então não envia", async () => {
    const { chatId } = await reminderUser({ complimentary: false });

    await runTask(tick, { timestamp: BEFORE_TRAINING });
    expect(sentTo(chatId)).toHaveLength(0);
  });

  it("quando o usuário já treinou hoje, então não envia", async () => {
    const { user, chatId } = await reminderUser();
    await createSession(user.id, { startedAt: new Date("2026-11-29T12:00:00Z") });

    await runTask(tick, { timestamp: BEFORE_TRAINING });
    expect(sentTo(chatId)).toHaveLength(0);
  });

  it("quando o Telegram falha, então libera o reminder_log e o próximo tick envia", async () => {
    const { user, chatId } = await reminderUser();
    telegramState.fail.set("sendMessage", { code: 500, description: "Internal Server Error" });

    expect(await runTask(tick, { timestamp: BEFORE_TRAINING })).toMatchObject({ reminders: { failed: 1 } });
    expect(await db.select().from(reminderLog).where(eq(reminderLog.userId, user.id))).toHaveLength(0);

    telegramState.fail.clear();
    expect(await runTask(tick, { timestamp: new Date(BEFORE_TRAINING.getTime() + 15 * 60_000) })).toMatchObject({ reminders: { sent: 1 } });
    expect(sentTo(chatId).length).toBeGreaterThanOrEqual(1);
  });
});
