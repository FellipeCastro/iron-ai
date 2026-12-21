import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db, sessions } from "@/db";
import { handleUpdate } from "@/lib/bot/handle-update";
import { closeSession } from "@/lib/services/workout";
import * as render from "@/lib/telegram/render";
import { createExercise, createSession, createSet, createSubscribedUser, linkTelegram } from "./helpers/factories";
import { track } from "./helpers/in-flight";
import { telegramTexts } from "./helpers/mocks";
import { telegramTextUpdate } from "./helpers/requests";

// A execução que fechou o treino morreu antes de responder: a sessão está encerrada, sem `summary_sent_at`.

beforeEach(() => vi.stubEnv("FAST_PATH", "off"));
const CHAT = 10;
const opts = { isLastAttempt: true, log: vi.fn(), report: vi.fn() };
const finish = () => track(handleUpdate(telegramTextUpdate(CHAT, "/terminei") as never, opts));

async function openWorkout() {
  const { user } = await createSubscribedUser("active");
  await linkTelegram(user.id, CHAT);
  const startedAt = new Date(Date.now() - 50 * 60_000);
  const session = await createSession(user.id, { open: true, startedAt });
  await createSet(session.id, (await createExercise({ name: "Supino reto" })).id, { createdAt: startedAt });
  return { user, session };
}
const row = async (id: string) => (await db.select().from(sessions).where(eq(sessions.id, id)))[0];

describe("resumo do treino que se perdeu", () => {
  it.each(["user", "complete"] as const)("quando o treino fechou (%s) sem o resumo sair, então a nova tentativa envia o resumo e pergunta a duração", async (reason) => {
    const { user, session } = await openWorkout();
    await closeSession(user, session.id, reason, null);

    await finish();

    const [summary, ask] = telegramTexts();
    expect(summary).toContain("Supino reto");
    expect(summary).toContain("50 min");
    expect(ask).toBe(render.confirmDuration(50));
    expect((await row(session.id)).summarySentAt).not.toBeNull();
  });

  it("quando o resumo já saiu, então um novo /terminei diz que não há treino", async () => {
    await openWorkout();
    await finish();
    const before = telegramTexts().length;

    await finish();

    expect(telegramTexts().slice(before)).toEqual([render.noOpenSession()]);
  });

  it("quando o treino terminou há mais de 1 hora ou foi fechado por inatividade, então não ressuscita o resumo", async () => {
    const { user, session } = await openWorkout();
    await closeSession(user, session.id, "user", null);
    await db.update(sessions).set({ endedAt: new Date(Date.now() - 61 * 60_000), startedAt: new Date(Date.now() - 120 * 60_000) }).where(eq(sessions.id, session.id));
    await finish();
    await db.update(sessions).set({ endedAt: new Date(), closeReason: "inactive" }).where(eq(sessions.id, session.id));
    await finish();

    expect(telegramTexts()).toEqual([render.noOpenSession(), render.noOpenSession()]);
  });
});
