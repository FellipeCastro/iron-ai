import { asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, sessions, setEntries, type User } from "@/db";
import { loadRoutine, saveRoutine } from "@/lib/services/routine";
import { addSetToSession, logSets, rewriteExerciseSets } from "@/lib/services/workout";
import { createExercise, createSession, createSet, createSubscribedUser } from "./helpers/factories";

// A fila do Trigger.dev roda uma mensagem por usuário de cada vez. Aqui ela não existe: a posição das séries tem de
// estar protegida pelo próprio banco.

const valid = async (userId: string) =>
  (
    await db
      .select({ sessionId: setEntries.sessionId, position: setEntries.setPosition, isExtra: setEntries.isExtra, reps: setEntries.reps, voidedAt: setEntries.voidedAt })
      .from(setEntries)
      .innerJoin(sessions, eq(sessions.id, setEntries.sessionId))
      .where(eq(sessions.userId, userId))
      .orderBy(asc(setEntries.createdAt), asc(setEntries.setPosition))
  ).filter((s) => !s.voidedAt);

async function scenario(plannedSets = 3) {
  const { user } = await createSubscribedUser("active");
  const exercise = await createExercise();
  await saveRoutine(user.id, [{ title: "Treino A", exercises: [{ exerciseId: exercise.id, plannedSets }] }]);
  const routine = (await loadRoutine(user.id))!;
  /** Treino aberto no dia A com `done` séries. */
  const open = async (done: number) => {
    const at = new Date(Date.now() - 60_000);
    const session = await createSession(user.id, { open: true, dayId: routine.days[0].id, startedAt: at });
    for (let i = 1; i <= done; i++) await createSet(session.id, exercise.id, { setPosition: i, createdAt: new Date(at.getTime() + i) });
    return session;
  };
  const log = (user: User, reps: number, updateId: number, count = 1) =>
    logSets(user, routine, [{ exerciseId: exercise.id, weight: 80, reps, count }], new Date(), null, updateId);
  return { user, exercise, open, log };
}

describe("duas mensagens diferentes do mesmo usuário ao mesmo tempo", () => {
  it("quando o treino está aberto, então cada série recebe uma posição e só a que passa do plano é extra", async () => {
    const { user, open, log } = await scenario(3);
    await open(2);

    const results = await Promise.all([log(user, 8, 9001), log(user, 9, 9002)]);

    expect(results.map((r) => r.replay)).toEqual([false, false]);
    const sets = await valid(user.id);
    expect(sets.map((s) => s.position)).toEqual([1, 2, 3, 4]);
    expect(sets.map((s) => s.isExtra)).toEqual([false, false, false, true]);
  });

  it("quando cada mensagem traz várias séries, então nenhuma posição se repete", async () => {
    const { user, open, log } = await scenario(6);
    await open(0);

    await Promise.all([log(user, 8, 9001, 2), log(user, 9, 9002, 2), log(user, 10, 9003)]);

    expect((await valid(user.id)).map((s) => s.position)).toEqual([1, 2, 3, 4, 5]);
  });

  it("quando a segunda mensagem lê o treino logo depois de a primeira gravar, no mesmo milissegundo, então as séries dela vêm depois", async () => {
    const { user, exercise, open } = await scenario(6);
    await open(0);
    const now = new Date();
    const logAt = (reps: number, updateId: number) => logSets(user, null, [{ exerciseId: exercise.id, weight: 80, reps, count: 2 }], now, null, updateId);

    await logAt(8, 9001);
    await logAt(9, 9002);

    const sets = await valid(user.id);
    expect(sets.map((s) => s.position)).toEqual([1, 2, 3, 4]);
    expect(sets.map((s) => s.reps)).toEqual([8, 8, 9, 9]);
  });

  it("quando não há treino aberto, então abre um só e as duas séries entram nele", async () => {
    const { user, log } = await scenario(3);

    await Promise.all([log(user, 8, 9001), log(user, 9, 9002)]);

    const sets = await valid(user.id);
    expect(sets.map((s) => s.position)).toEqual([1, 2]);
    expect(new Set(sets.map((s) => s.sessionId)).size).toBe(1);
    expect(await db.select().from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(1);
  });
});

describe("outras gravações ao mesmo tempo", () => {
  it("quando a MESMA mensagem roda 2 vezes juntas, então grava 1 série e a outra é reconhecida como repetição", async () => {
    const { user, open, log } = await scenario(3);
    await open(1);

    const results = await Promise.all([log(user, 8, 9001), log(user, 8, 9001)]);

    expect(results.map((r) => r.replay).sort()).toEqual([false, true]);
    expect((await valid(user.id)).map((s) => s.position)).toEqual([1, 2]);
  });

  it("quando o site adiciona uma série enquanto o bot registra outra, então as posições não se repetem", async () => {
    const { user, exercise, open, log } = await scenario(6);
    const session = await open(1);

    await Promise.all([log(user, 8, 9001), addSetToSession(user, session.id, { exerciseId: exercise.id, weight: 90, reps: 5 })]);

    expect((await valid(user.id)).map((s) => s.position).sort()).toEqual([1, 2, 3]);
  });

  it("quando o usuário redefine as séries do exercício enquanto outra mensagem registra, então as posições não se repetem", async () => {
    const { user, exercise, open, log } = await scenario(6);
    await open(1);

    await Promise.all([
      log(user, 8, 9001),
      rewriteExerciseSets(user, exercise.id, [{ weight: 50, reps: 12 }, { weight: 50, reps: 12 }, { weight: 50, reps: 12 }] as Parameters<typeof rewriteExerciseSets>[2], 9002),
    ]);

    const positions = (await valid(user.id)).map((s) => s.position);
    expect(new Set(positions).size).toBe(positions.length);
  });
});
