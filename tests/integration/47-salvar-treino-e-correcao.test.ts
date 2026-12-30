import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { saveSessionAction, updateSetAction } from "@/app/(app)/actions";
import { db, sessions, setEntries, setTargets } from "@/db";
import { createExercise, createSession, createSet, createSubscribedUser } from "./helpers/factories";
import { signIn } from "./helpers/mocks";

// "Salvar treino" e a correção de uma série (site ou bot) mexendo no mesmo treino.

const OK = { ok: true, data: undefined };

const valid = (sessionId: string) =>
  db.select().from(setEntries).where(and(eq(setEntries.sessionId, sessionId), isNull(setEntries.voidedAt))).orderBy(asc(setEntries.createdAt));
const targetsOf = (userId: string, exerciseId: string) =>
  db.select().from(setTargets).where(and(eq(setTargets.userId, userId), eq(setTargets.exerciseId, exerciseId)));

/** Assinante logado e um treino com uma série de 80 kg x 8; o pedido muda a carga para 90 e adiciona outro exercício. */
async function scenario() {
  const { user } = await createSubscribedUser("active");
  const [exercise, other] = [await createExercise(), await createExercise()];
  const session = await createSession(user.id);
  const set = await createSet(session.id, exercise.id);
  signIn(user.clerkId);
  const input = {
    sessionId: session.id,
    baseSetIds: [set.id],
    kept: [{ id: set.id, weight: 90, reps: 8 }],
    added: [{ requestId: randomUUID(), exerciseId: other.id, weight: 20, reps: 10 }],
  };
  return { user, exercise, other, session, set, input };
}

describe("salvar o treino x corrigir uma série", () => {
  it("quando a gravação caiu antes das metas e uma correção veio depois, então o reenvio dá conflito mas refaz as metas", async () => {
    const { user, exercise, other, session, input } = await scenario();
    await saveSessionAction(input);
    // Estado deixado por uma tentativa que caiu logo depois de gravar as séries.
    await db.delete(setTargets).where(eq(setTargets.userId, user.id));
    const saved = (await valid(session.id)).find((s) => s.exerciseId === exercise.id)!;
    // A correção só refaz as metas do próprio exercício.
    expect(await updateSetAction({ setId: saved.id, weight: 95, reps: 8 })).toMatchObject({ ok: true });
    expect(await targetsOf(user.id, other.id)).toEqual([]);
    const before = await valid(session.id);

    expect(await saveSessionAction(input)).toMatchObject({ ok: false, error: expect.stringContaining("mudou") });

    expect(await valid(session.id)).toEqual(before);
    expect(await targetsOf(user.id, other.id)).toMatchObject([{ weight: 20, reps: 10 }]);
    expect(await targetsOf(user.id, exercise.id)).toMatchObject([{ weight: 95, reps: 8 }]);
  });

  it("quando a correção chega com o treino já travado por quem vai travar as séries, então ela espera e não há deadlock", async () => {
    const { session, set } = await scenario();
    // Mesma ordem de travas de saveSessionEdit (treino, depois séries), com uma pausa no meio para a correção chegar.
    const saving = db.batch([
      db.select({ id: sessions.id }).from(sessions).where(eq(sessions.id, session.id)).for("update"),
      db.execute(sql`select pg_sleep(1)`),
      db.select({ id: setEntries.id }).from(setEntries).where(eq(setEntries.sessionId, session.id)).for("update"),
    ]);
    const correcting = (async () => {
      await new Promise((resolve) => setTimeout(resolve, 300));
      return updateSetAction({ setId: set.id, weight: 85, reps: 8 });
    })();

    const [locked, corrected] = await Promise.allSettled([saving, correcting]);

    expect(locked.status).toBe("fulfilled");
    expect(corrected).toMatchObject({ status: "fulfilled", value: { ok: true } });
    expect(await valid(session.id)).toMatchObject([{ weight: 85, supersedesId: set.id }]);
  });

  it("quando as duas chegam ao mesmo tempo, então só uma muda a série e a outra é recusada", async () => {
    for (let i = 0; i < 5; i++) {
      const { session, set, input } = await scenario();

      const [saved, corrected] = await Promise.all([saveSessionAction(input), updateSetAction({ setId: set.id, weight: 85, reps: 8 })]);

      expect([saved.ok, corrected.ok].filter(Boolean)).toHaveLength(1);
      expect((await valid(session.id)).map((s) => s.weight)).toEqual(saved.ok ? [90, 20] : [85]);
      if (saved.ok) expect(saved).toEqual(OK);
    }
  });
});
