import { and, asc, eq, isNull } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { saveRoutineAction } from "@/app/(app)/actions";
import { db, exercises, sessions, setEntries, setPositionRemovals, setTargets } from "@/db";
import { loadRoutine, saveRoutine } from "@/lib/services/routine";
import { loadLog, rewriteExerciseSets } from "@/lib/services/workout";
import { applyDelete } from "@/lib/services/workout/corrections";
import { createExercise, createSession, createSet, createSubscribedUser, createUser } from "./helpers/factories";
import { signIn } from "./helpers/mocks";

/** Roda uma vez no meio do planejamento de rewriteExerciseSets: depois de ler as séries, antes de gravar. */
const meanwhile = vi.hoisted(() => ({ run: null as null | (() => Promise<unknown>) }));
vi.mock("@/lib/services/routine", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/services/routine")>();
  return {
    ...real,
    loadDay: async (dayId: string) => {
      const run = meanwhile.run;
      meanwhile.run = null;
      await run?.();
      return real.loadDay(dayId);
    },
  };
});
afterEach(() => void (meanwhile.run = null));

const validSets = (sessionId: string) =>
  db.select().from(setEntries).where(and(eq(setEntries.sessionId, sessionId), isNull(setEntries.voidedAt))).orderBy(asc(setEntries.setPosition));

describe("apagar uma série que outra operação já anulou", () => {
  it("quando a outra parou antes de refazer as metas, então refaz e segue respondendo que não achou", async () => {
    const user = await createUser();
    const session = await createSession(user.id);
    const set = await createSet(session.id, (await createExercise()).id);
    const [read] = await loadLog(user.id, { setId: set.id });
    await db.insert(setTargets).values({ userId: user.id, exerciseId: set.exerciseId, setPosition: 1, weight: 80, reps: 9, sourceEntryId: set.id });
    await db.update(setEntries).set({ voidedAt: new Date() }).where(eq(setEntries.id, set.id));

    expect(await applyDelete(user, read)).toBeNull();

    expect(await db.select().from(setTargets)).toEqual([]);
  });
});

describe("redefinir séries enquanto o treino muda", () => {
  /** Um treino anterior, encerrado há pouco, e o atual, aberto, com 2 séries do mesmo exercício. */
  async function scenario() {
    const user = await createUser();
    const exercise = await createExercise();
    await saveRoutine(user.id, [{ title: "A", exercises: [{ exerciseId: exercise.id, plannedSets: 3 }] }]);
    const dayId = (await loadRoutine(user.id))!.days[0].id;
    const at = (minutes: number) => new Date(Date.now() - minutes * 60_000);
    const previous = await createSession(user.id, { dayId, startedAt: at(90) });
    await createSet(previous.id, exercise.id, { weight: 40, createdAt: at(90) });
    const current = await createSession(user.id, { dayId, open: true, startedAt: at(20) });
    for (const setPosition of [1, 2]) await createSet(current.id, exercise.id, { setPosition, createdAt: at(20 - setPosition) });
    return { user, exercise, previous, current };
  }
  const desired = [{ weight: 50, reps: 12 }];

  it("quando o treino escolhido é apagado, então devolve conflito e não mexe no outro treino", async () => {
    const { user, exercise, previous, current } = await scenario();
    meanwhile.run = () => db.delete(sessions).where(eq(sessions.id, current.id));

    expect(await rewriteExerciseSets(user, exercise.id, desired, 9101)).toBe("conflict");

    expect(await validSets(previous.id)).toMatchObject([{ weight: 40, reps: 8 }]);
    expect(await db.select().from(sessions)).toHaveLength(1);
  });

  it("quando outro treino e outro exercício entram no meio, então a nova tentativa segue no treino e no exercício do começo", async () => {
    const { user, exercise, current } = await scenario();
    const other = await createExercise();
    let newer = "";
    meanwhile.run = async () => {
      await createSet(current.id, other.id, { createdAt: new Date() });
      await db.update(sessions).set({ endedAt: new Date(), closeReason: "user" }).where(eq(sessions.id, current.id));
      newer = (await createSession(user.id, { open: true, startedAt: new Date() })).id;
      await createSet(newer, exercise.id, { weight: 99 });
    };

    expect(await rewriteExerciseSets(user, null, desired, 9102)).toMatchObject({ changed: true, sessionId: current.id });

    const sets = await validSets(current.id);
    expect(sets.filter((s) => s.exerciseId === exercise.id)).toMatchObject([{ weight: 50, reps: 12 }]);
    expect(sets.filter((s) => s.exerciseId === other.id)).toMatchObject([{ weight: 80, reps: 8 }]);
    expect(await validSets(newer)).toMatchObject([{ weight: 99 }]);
  });
});

describe("ids em maiúsculas ao salvar a rotina", () => {
  it("quando o id vem em maiúsculas, então renomeia e registra a remoção como em minúsculas", async () => {
    const { user } = await createSubscribedUser("active");
    signIn(user.clerkId);
    const custom = await createExercise({ ownerUserId: user.id, name: "Rosca" });
    const exercise = { plannedSets: 2, removedPositions: [2] };

    const saved = await saveRoutineAction(
      [
        { title: "", exercises: [{ ...exercise, id: custom.id.toUpperCase(), name: "Rosca nova" }] },
        { title: "", exercises: [{ ...exercise, id: custom.id }] },
      ],
      { baseVersion: 0 },
    );

    expect(saved).toMatchObject({ ok: true, data: { renamed: { [custom.id]: { id: custom.id, name: "Rosca nova" } } } });
    expect(await db.select().from(exercises)).toMatchObject([{ name: "Rosca nova" }]);
    expect(await db.select().from(setPositionRemovals)).toMatchObject([{ exerciseId: custom.id, position: 2 }]);
  });
});
