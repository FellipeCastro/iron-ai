import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { addSetAction, deleteSetAction, updateSetAction } from "@/app/(app)/actions";
import { db, setEntries, setTargets } from "@/db";
import { createExercise, createSession, createSet, createSubscribedUser } from "./helpers/factories";
import { signIn } from "./helpers/mocks";

// "Adicionar série" no site: a resposta pode se perder depois de a série ser gravada. O cliente reenvia a mesma chave,
// e o servidor reconhece a repetição pela coluna única `set_entries.request_id`.

const rows = (sessionId: string) => db.select().from(setEntries).where(eq(setEntries.sessionId, sessionId)).orderBy(setEntries.createdAt);
const valid = async (sessionId: string) => (await rows(sessionId)).filter((s) => !s.voidedAt);
const targetsOf = (userId: string) => db.select().from(setTargets).where(eq(setTargets.userId, userId)).orderBy(setTargets.setPosition);

/** Assinante logado, com um treino encerrado de uma série, e o pedido pronto para ser repetido. */
async function scenario() {
  const { user } = await createSubscribedUser("active");
  const exercise = await createExercise();
  const session = await createSession(user.id);
  await createSet(session.id, exercise.id);
  signIn(user.clerkId);
  const input = { sessionId: session.id, exerciseId: exercise.id, weight: 90, reps: 5, idempotencyKey: randomUUID() };
  return { user, exercise, session, input };
}

describe("web: adicionar série com chave de idempotência", () => {
  it("quando o mesmo pedido chega 2 vezes, então grava 1 série, as duas respostas são de sucesso e as metas não mudam", async () => {
    const { user, session, input } = await scenario();

    expect(await addSetAction(input)).toEqual({ ok: true, data: undefined });
    const sets = await rows(session.id);
    const targets = (await targetsOf(user.id)).map((t) => [t.setPosition, t.weight, t.reps, t.sourceEntryId]);
    expect(await addSetAction(input)).toEqual({ ok: true, data: undefined });

    expect(sets).toHaveLength(2);
    expect(await rows(session.id)).toEqual(sets);
    expect((await targetsOf(user.id)).map((t) => [t.setPosition, t.weight, t.reps, t.sourceEntryId])).toEqual(targets);
  });

  it("quando o mesmo pedido chega 2 vezes ao mesmo tempo, então grava 1 série só", async () => {
    const { session, input } = await scenario();

    const results = await Promise.all([addSetAction(input), addSetAction(input)]);

    expect(results).toEqual([
      { ok: true, data: undefined },
      { ok: true, data: undefined },
    ]);
    expect(await valid(session.id)).toHaveLength(2);
  });

  it("quando a série foi gravada mas o recálculo falhou no meio, então repetir refaz as metas sem gravar outra série", async () => {
    const { user, exercise, session, input } = await scenario();
    // Estado deixado por uma tentativa que caiu logo após o insert: a série existe e as metas não.
    const saved = await createSet(session.id, exercise.id, { setPosition: 2, weight: 90, reps: 5, requestId: input.idempotencyKey });
    expect(await targetsOf(user.id)).toHaveLength(0);

    expect(await addSetAction(input)).toEqual({ ok: true, data: undefined });

    expect(await valid(session.id)).toHaveLength(2);
    expect((await targetsOf(user.id)).some((t) => t.sourceEntryId === saved.id)).toBe(true);
  });

  it("quando a chave já gravou uma série com outros valores, então avisa e não grava nada", async () => {
    const { session, input } = await scenario();
    const other = await createExercise();
    await addSetAction(input);
    const before = await rows(session.id);

    for (const change of [{ weight: 100 }, { reps: 8 }, { exerciseId: other.id }]) {
      expect(await addSetAction({ ...input, ...change })).toMatchObject({ ok: false, code: "set_already_added" });
    }

    expect(await rows(session.id)).toEqual(before);
  });

  it("quando a carga é arredondada ao gravar, então a repetição ainda é reconhecida como o mesmo pedido", async () => {
    const { session, input } = await scenario();
    const odd = { ...input, weight: 22.555 };

    expect(await addSetAction(odd)).toMatchObject({ ok: true });
    expect(await addSetAction(odd)).toMatchObject({ ok: true });

    expect(await valid(session.id)).toHaveLength(2);
  });

  it("quando a série foi corrigida ou apagada antes da repetição, então ela não volta", async () => {
    const { session, input } = await scenario();
    await addSetAction(input);
    const added = (await valid(session.id)).find((s) => s.weight === 90)!;

    expect(await updateSetAction({ setId: added.id, weight: 95, reps: 5 })).toMatchObject({ ok: true });
    expect(await addSetAction(input)).toMatchObject({ ok: true });
    expect((await valid(session.id)).map((s) => s.weight).sort()).toEqual([80, 95]);

    const fixed = (await valid(session.id)).find((s) => s.weight === 95)!;
    expect(await deleteSetAction({ setId: fixed.id })).toMatchObject({ ok: true });
    expect(await addSetAction(input)).toMatchObject({ ok: true });
    expect((await valid(session.id)).map((s) => s.weight)).toEqual([80]);
  });

  it("quando as chaves são diferentes, então séries iguais são gravadas as duas", async () => {
    const { session, input } = await scenario();

    await addSetAction(input);
    await addSetAction({ ...input, idempotencyKey: randomUUID() });

    expect((await valid(session.id)).map((s) => s.setPosition).sort()).toEqual([1, 2, 3]);
  });

  it("quando dois usuários usam a mesma chave, então um não interfere no outro", async () => {
    const a = await scenario();
    await addSetAction(a.input);
    const b = await scenario();

    expect(await addSetAction({ ...b.input, idempotencyKey: a.input.idempotencyKey })).toMatchObject({ ok: true });

    expect(await valid(a.session.id)).toHaveLength(2);
    expect(await valid(b.session.id)).toHaveLength(2);
  });

  it("quando a chave não é um UUID, então é recusada sem gravar", async () => {
    const { session, input } = await scenario();

    expect(await addSetAction({ ...input, idempotencyKey: "x" })).toMatchObject({ ok: false });

    expect(await valid(session.id)).toHaveLength(1);
  });
});
