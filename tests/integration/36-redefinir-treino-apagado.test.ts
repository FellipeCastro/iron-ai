import { eq } from "drizzle-orm";
import { expect, it, vi } from "vitest";
import { db, sessions, setEntries } from "@/db";
import { handleUpdate } from "@/lib/bot/handle-update";
import * as render from "@/lib/telegram/render";
import { createExercise, createSession, createSet, createSubscribedUser, linkTelegram } from "./helpers/factories";
import { track } from "./helpers/in-flight";
import { openaiState, telegramTexts } from "./helpers/mocks";
import { telegramTextUpdate } from "./helpers/requests";

/** Faz o treino em uso sumir entre a escolha dele e a gravação. */
const race = vi.hoisted(() => ({ checks: 0, deleteSession: null as null | (() => Promise<unknown>) }));
vi.mock("@/lib/services/workout/log", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/services/workout/log")>();
  return {
    ...real,
    // rewriteExerciseSets lê as séries do treino antes de planejar a gravação.
    loadLog: async (...args: Parameters<typeof real.loadLog>) => {
      const log = await real.loadLog(...args);
      if (race.checks >= 2 && race.deleteSession && args[1]?.sessionId && log.length > 0) {
        const run = race.deleteSession;
        race.deleteSession = null;
        await run();
      }
      return log;
    },
  };
});
// O bot confere a marca do update ao receber a mensagem e de novo logo antes de redefinir: a corrida só vale a partir da segunda.
vi.mock("@/lib/services/workout", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/services/workout")>();
  return { ...real, updateAlreadyLogged: async (...args: Parameters<typeof real.updateAlreadyLogged>) => (race.checks++, real.updateAlreadyLogged(...args)) };
});

it("quando o treino é apagado no meio da redefinição, então o bot não registra séries novas nem altera o treino anterior", async () => {
  vi.stubEnv("FAST_PATH", "off");
  const { user } = await createSubscribedUser("active");
  await linkTelegram(user.id, 95);
  const exercise = await createExercise({ name: "Supino reto", aliases: ["supino"] });
  const previous = await createSession(user.id, { startedAt: new Date(Date.now() - 90 * 60_000) });
  await createSet(previous.id, exercise.id, { weight: 40 });
  const current = await createSession(user.id, { open: true, startedAt: new Date(Date.now() - 10 * 60_000) });
  await createSet(current.id, exercise.id);
  openaiState.parsed = { intent: { type: "replace_sets", exercise: "supino", groups: [{ weight_kg: 50, reps: 12, sets: 3 }] }, confidence: 1 };
  race.deleteSession = () => db.delete(sessions).where(eq(sessions.id, current.id));

  const update = telegramTextUpdate(95, "na verdade foram 3 séries de 12 com 50 no supino");
  await track(handleUpdate(update as never, { isLastAttempt: true, log: vi.fn(), report: vi.fn() }));

  expect(race.deleteSession).toBeNull();
  expect(telegramTexts()).toEqual([render.nothingToCorrect()]);
  expect(await db.select().from(setEntries)).toMatchObject([{ sessionId: previous.id, weight: 40, reps: 8, voidedAt: null }]);
  expect(await db.select().from(sessions)).toHaveLength(1);
});
