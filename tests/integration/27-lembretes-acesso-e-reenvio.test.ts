import { afterEach, describe, expect, it } from "vitest";
import { db, reminderLog, reportLog } from "@/db";
import { reports } from "@/trigger/reports";
import { tick } from "@/trigger/tick";
import { createExercise, createSession, createSet, createSubscription, createUser, linkTelegram } from "./helpers/factories";
import { telegramCalls } from "./helpers/mocks";
import { runTask } from "./helpers/tasks";

const DAY = 86_400_000;
// Domingo, 29/11/2026, 18:40 em São Paulo: hora do lembrete de um treino às 19:00 e do relatório semanal.
const SUNDAY = new Date("2026-11-29T21:40:00Z");
const FRIDAY = new Date("2026-11-27T15:00:00Z");
const later = (minutes: number) => new Date(SUNDAY.getTime() + minutes * 60_000);

/** Usuário que receberia o lembrete (treino não feito no dia) e o relatório (treinou na semana). */
async function person(subscription: Parameters<typeof createSubscription>[1]) {
  const user = await createUser({ reminderTime: "19:00", trainingDays: [7] });
  await createSubscription(user.id, subscription);
  const { chatId } = await linkTelegram(user.id);
  const session = await createSession(user.id, { startedAt: FRIDAY });
  await createSet(session.id, (await createExercise()).id, { createdAt: FRIDAY });
  return { user, chatId };
}
const sent = () => telegramCalls.filter((c) => c.method === "sendMessage");

describe("quem perdeu o acesso não recebe lembrete nem relatório", () => {
  it.each([
    ["o período pago acabou e o status ainda é active", { status: "active", currentPeriodEnd: new Date(Date.now() - DAY) }],
    ["a carência do past_due acabou", { status: "past_due", currentPeriodStart: new Date(Date.now() - 8 * DAY) }],
  ])("quando %s, então nada é enviado nem marcado", async (_label, subscription) => {
    await person(subscription);

    expect(await runTask(tick, { timestamp: SUNDAY })).toMatchObject({ reminders: { sent: 0 } });
    expect(await runTask(reports, { timestamp: SUNDAY })).toMatchObject({ sent: 0 });

    expect(sent()).toHaveLength(0);
    expect(await db.select().from(reminderLog)).toHaveLength(0);
    expect(await db.select().from(reportLog)).toHaveLength(0);
  });

  it("quando está em dia ou dentro da carência, então recebe os dois", async () => {
    await person({ status: "active" });
    await person({ status: "past_due", currentPeriodStart: new Date(Date.now() - 2 * DAY) });

    expect(await runTask(tick, { timestamp: SUNDAY })).toMatchObject({ reminders: { sent: 2 } });
    expect(await runTask(reports, { timestamp: SUNDAY })).toMatchObject({ sent: 2 });
  });
});

describe("resposta do Telegram perdida", () => {
  const stubbed = globalThis.fetch;
  afterEach(() => void (globalThis.fetch = stubbed));

  /** O `fetch` ao sendMessage falha com `code`; `delivered` diz se a mensagem chegou ao Telegram antes da falha. */
  function breakSend(code: string, delivered: boolean) {
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).includes("api.telegram.org") || !String(input).endsWith("/sendMessage")) return stubbed(input, init);
      if (delivered) await stubbed(input, init);
      throw new TypeError("fetch failed", { cause: Object.assign(new Error(code), { code }) });
    }) as typeof fetch;
  }

  it("quando a conexão cai depois do envio, então não repete o lembrete nem o relatório", async () => {
    await person({ status: "active" });
    breakSend("ECONNRESET", true);
    expect(await runTask(tick, { timestamp: SUNDAY })).toMatchObject({ reminders: { sent: 0, failed: 1 } });
    expect(await runTask(reports, { timestamp: SUNDAY })).toMatchObject({ sent: 0, failed: 1 });
    expect(sent()).toHaveLength(2);

    globalThis.fetch = stubbed;
    expect(await runTask(tick, { timestamp: later(15) })).toMatchObject({ reminders: { sent: 0 } });
    expect(await runTask(reports, { timestamp: later(60) })).toMatchObject({ sent: 0 });
    expect(sent()).toHaveLength(2);
  });

  it("quando nem chegou a conectar, então a próxima execução envia", async () => {
    await person({ status: "active" });
    breakSend("ECONNREFUSED", false);
    expect(await runTask(tick, { timestamp: SUNDAY })).toMatchObject({ reminders: { failed: 1 } });
    expect(await runTask(reports, { timestamp: SUNDAY })).toMatchObject({ failed: 1 });

    globalThis.fetch = stubbed;
    expect(await runTask(tick, { timestamp: later(15) })).toMatchObject({ reminders: { sent: 1 } });
    expect(await runTask(reports, { timestamp: later(60) })).toMatchObject({ sent: 1 });
    expect(sent()).toHaveLength(2);
  });
});
