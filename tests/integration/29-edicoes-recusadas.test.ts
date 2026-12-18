import { and, eq, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { deleteSetAction, saveRoutineAction } from "@/app/(app)/actions";
import { db, exercises, routineDays, routineExercises, routines, setEntries } from "@/db";
import { applyDelete } from "@/lib/services/workout/corrections";
import { editSetById, loadLog } from "@/lib/services/workout";
import { createExercise, createSession, createSet, createSubscribedUser } from "./helpers/factories";
import { signIn } from "./helpers/mocks";

async function subscriber() {
  const { user } = await createSubscribedUser("active");
  signIn(user.clerkId);
  return user;
}

describe("apagar uma série que foi corrigida no meio do caminho", () => {
  const validSets = (sessionId: string) => db.select().from(setEntries).where(and(eq(setEntries.sessionId, sessionId), isNull(setEntries.voidedAt)));

  it("quando a correção entra entre a leitura e a gravação, então não diz que removeu", async () => {
    const user = await subscriber();
    const session = await createSession(user.id);
    const set = await createSet(session.id, (await createExercise()).id);
    const [read] = await loadLog(user.id, { setId: set.id });
    await editSetById(user, set.id, { weight: 100, reps: 5 });

    expect(await applyDelete(user, read)).toBeNull();

    expect(await validSets(session.id)).toMatchObject([{ weight: 100, reps: 5 }]);
  });

  it("quando corrigir e apagar chegam juntos, então a resposta do apagar bate com o que ficou", async () => {
    const user = await subscriber();
    const session = await createSession(user.id);
    const set = await createSet(session.id, (await createExercise()).id);

    const [, removed] = await Promise.all([editSetById(user, set.id, { weight: 100, reps: 5 }), deleteSetAction({ setId: set.id })]);

    expect(await validSets(session.id)).toHaveLength(removed.ok ? 0 : 1);
    if (!removed.ok) expect(removed.error).toBe("Série não encontrada.");
  });
});

describe("renomear exercício num salvamento recusado", () => {
  const day = (...list: { id: string; name?: string }[]) => ({ title: "", exercises: list.map((e) => ({ plannedSets: 3, ...e })) });
  const own = (userId: string) => db.select().from(exercises).where(eq(exercises.ownerUserId, userId)).orderBy(exercises.name);
  const STALE = { ok: false, error: "Seus treinos mudaram desde que você abriu a página. Recarregue para ver a versão atual." };

  it("quando a rotina mudou em outra aba, então o nome não muda e nenhuma cópia do catálogo é criada", async () => {
    const user = await subscriber();
    const custom = await createExercise({ ownerUserId: user.id, name: "Rosca" });
    const catalog = await createExercise({ name: "Supino" });
    expect(await saveRoutineAction([day(custom, catalog)].map((d) => ({ ...d, exercises: d.exercises.map(({ id, plannedSets }) => ({ id, plannedSets })) })), { baseVersion: 0 })).toMatchObject({ ok: true });

    const stale = await saveRoutineAction([day({ id: custom.id, name: "Rosca nova" }, { id: catalog.id, name: "Supino novo" })], { baseVersion: 0 });

    expect(stale).toEqual(STALE);
    expect((await own(user.id)).map((e) => e.name)).toEqual(["Rosca"]);
  });

  it("quando 2 salvamentos simultâneos renomeiam, então só o nome do que venceu fica", async () => {
    const user = await subscriber();
    const custom = await createExercise({ ownerUserId: user.id, name: "Rosca" });

    const results = await Promise.all(["Rosca A", "Rosca B"].map((name) => saveRoutineAction([day({ id: custom.id, name })], { baseVersion: 0 })));

    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results).toContainEqual(STALE);
    const winner = results.findIndex((r) => r.ok);
    expect((await own(user.id)).map((e) => e.name)).toEqual([["Rosca A", "Rosca B"][winner]]);
    expect(await db.select().from(routines).where(eq(routines.userId, user.id))).toHaveLength(1);
  });

  it("quando salva, então a rotina aponta para a cópia renomeada; renomear um e dar o nome antigo a outro funciona", async () => {
    const user = await subscriber();
    const custom = await createExercise({ ownerUserId: user.id, name: "Rosca" });
    const catalog = await createExercise({ name: "Supino" });

    const saved = await saveRoutineAction([day({ id: custom.id, name: "Rosca direta" }, { id: catalog.id, name: "Rosca" })], { baseVersion: 0 });

    if (!saved.ok) throw new Error(saved.error);
    const list = await own(user.id);
    expect(list.map((e) => e.name)).toEqual(["Rosca", "Rosca direta"]);
    expect(saved.data.renamed).toEqual({ [custom.id]: { id: custom.id, name: "Rosca direta" }, [catalog.id]: { id: list[0].id, name: "Rosca" } });
    const planned = await db.select({ id: routineExercises.exerciseId }).from(routineExercises).innerJoin(routineDays, eq(routineDays.id, routineExercises.dayId)).orderBy(routineExercises.order);
    expect(planned.map((p) => p.id)).toEqual([custom.id, list[0].id]);
  });

  it("quando 2 exercícios do catálogo recebem o mesmo nome, então usam a mesma cópia", async () => {
    const user = await subscriber();
    const [a, b] = [await createExercise(), await createExercise()];

    const saved = await saveRoutineAction([day({ id: a.id, name: "Meu supino" }), day({ id: b.id, name: "Meu supino" })], { baseVersion: 0 });

    if (!saved.ok) throw new Error(saved.error);
    expect(await own(user.id)).toHaveLength(1);
    expect(saved.data.renamed[a.id]).toEqual(saved.data.renamed[b.id]);
  });
});
