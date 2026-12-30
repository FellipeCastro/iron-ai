import { randomUUID } from "node:crypto";
import { and, asc, eq, isNull } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { addSetAction, saveSessionAction, updateSetAction } from "@/app/(app)/actions";
import { db, setEntries, setTargets } from "@/db";
import { saveRoutine, loadRoutine } from "@/lib/services/routine";
import { createExercise, createSession, createSet, createSubscribedUser } from "./helpers/factories";
import { signIn } from "./helpers/mocks";

// "Salvar treino" no Histórico: todas as mudanças do treino vão num pedido só e são gravadas juntas ou nenhuma.

const OK = { ok: true, data: undefined };
const CONFLICT = { ok: false, error: "Este treino mudou desde que você abriu a página. Recarregue para ver a versão atual." };
const NOT_FOUND = { ok: false, error: "Treino ou exercício não encontrado." };

const rows = (sessionId: string) => db.select().from(setEntries).where(eq(setEntries.sessionId, sessionId)).orderBy(asc(setEntries.createdAt), asc(setEntries.id));
const valid = (sessionId: string) =>
  db.select().from(setEntries).where(and(eq(setEntries.sessionId, sessionId), isNull(setEntries.voidedAt))).orderBy(asc(setEntries.createdAt), asc(setEntries.setPosition));
const targetsOf = (userId: string, exerciseId: string) =>
  db.select().from(setTargets).where(and(eq(setTargets.userId, userId), eq(setTargets.exerciseId, exerciseId))).orderBy(asc(setTargets.setPosition));

/** Assinante logado e um treino com 3 séries; o pedido corrige a 1ª, mantém a 2ª, remove a 3ª e adiciona outro exercício. */
async function scenario() {
  const { user } = await createSubscribedUser("active");
  const [exercise, other] = [await createExercise(), await createExercise()];
  const session = await createSession(user.id);
  const at = (n: number) => new Date(session.startedAt.getTime() + n * 60_000);
  const sets = [];
  for (const n of [1, 2, 3]) sets.push(await createSet(session.id, exercise.id, { setPosition: n, createdAt: at(n) }));
  signIn(user.clerkId);
  const input = {
    sessionId: session.id,
    baseSetIds: sets.map((s) => s.id),
    kept: [
      { id: sets[0].id, weight: 90, reps: 6 },
      { id: sets[1].id, weight: 80, reps: 8 },
    ],
    added: [{ requestId: randomUUID(), exerciseId: other.id, weight: 22.555, reps: 10 }],
  };
  return { user, exercise, other, session, sets, input };
}

describe("web: salvar o treino do histórico", () => {
  it("quando corrige, remove e adiciona, então grava tudo e refaz as metas", async () => {
    const { user, exercise, other, session, sets, input } = await scenario();

    expect(await saveSessionAction(input)).toEqual(OK);

    expect(await valid(session.id)).toMatchObject([
      { exerciseId: exercise.id, setPosition: 1, weight: 90, reps: 6, supersedesId: sets[0].id, createdAt: sets[0].createdAt },
      { id: sets[1].id, setPosition: 2, weight: 80, reps: 8 },
      { exerciseId: other.id, setPosition: 1, weight: 22.56, reps: 10 },
    ]);
    expect((await targetsOf(user.id, exercise.id)).map((t) => t.setPosition)).toEqual([1, 2]);
    expect(await targetsOf(user.id, other.id)).toHaveLength(1);
  });

  it("quando um exercício inteiro sai, então as metas dele somem", async () => {
    const { user, exercise, other, session, input } = await scenario();
    await saveSessionAction(input);
    const now = await valid(session.id);
    const added = now.find((s) => s.exerciseId === other.id)!;

    expect(await saveSessionAction({ sessionId: session.id, baseSetIds: now.map((s) => s.id), kept: [{ id: added.id, weight: added.weight, reps: added.reps }], added: [] })).toEqual(OK);

    expect(await valid(session.id)).toMatchObject([{ id: added.id }]);
    expect(await targetsOf(user.id, exercise.id)).toEqual([]);
  });

  it("quando adiciona além do planejado no dia, então só o excedente conta como extra", async () => {
    const { user, exercise, input: base } = await scenario();
    await saveRoutine(user.id, [{ title: "A", exercises: [{ exerciseId: exercise.id, plannedSets: 2 }] }]);
    const session = await createSession(user.id, { dayId: (await loadRoutine(user.id))!.days[0].id });
    const set = await createSet(session.id, exercise.id);
    const added = [1, 2].map(() => ({ requestId: randomUUID(), exerciseId: exercise.id, weight: 80, reps: 8 }));

    expect(await saveSessionAction({ sessionId: session.id, baseSetIds: [set.id], kept: [{ id: set.id, weight: 80, reps: 8 }], added: [...added, base.added[0]] })).toEqual(OK);

    expect((await valid(session.id)).map((s) => [s.setPosition, s.isExtra])).toEqual([
      [1, false],
      [2, false],
      [3, true],
      [1, true],
    ]);
  });

  it("quando o mesmo pedido chega 2 vezes, então a segunda responde sucesso e não grava nada", async () => {
    const { session, input } = await scenario();
    expect(await saveSessionAction(input)).toEqual(OK);
    const saved = await rows(session.id);

    expect(await saveSessionAction(input)).toEqual(OK);

    expect(await rows(session.id)).toEqual(saved);
  });

  it("quando o mesmo pedido chega 2 vezes ao mesmo tempo, então grava uma vez só", async () => {
    const { session, input } = await scenario();

    expect(await Promise.all([saveSessionAction(input), saveSessionAction(input)])).toEqual([OK, OK]);

    expect(await rows(session.id)).toHaveLength(5);
    expect(await valid(session.id)).toHaveLength(3);
  });

  it("quando a gravação entrou mas as metas falharam no meio, então repetir refaz as metas", async () => {
    const { user, exercise, session, input } = await scenario();
    await saveSessionAction(input);
    const saved = await rows(session.id);
    // Estado deixado por uma tentativa que caiu logo depois de gravar as séries.
    await db.delete(setTargets).where(eq(setTargets.userId, user.id));

    expect(await saveSessionAction(input)).toEqual(OK);

    expect(await rows(session.id)).toEqual(saved);
    expect(await targetsOf(user.id, exercise.id)).toHaveLength(2);
  });

  it("quando duas abas salvam mudanças diferentes ao mesmo tempo, então só uma entra, inteira", async () => {
    const { session, input } = await scenario();
    const tab = (weight: number) => ({ ...input, kept: input.kept.map((k) => ({ ...k, weight })), added: [{ ...input.added[0], requestId: randomUUID(), weight }] });

    const results = await Promise.all([saveSessionAction(tab(100)), saveSessionAction(tab(200))]);

    expect(results).toContainEqual(OK);
    expect(results).toContainEqual(CONFLICT);
    const winner = results[0].ok ? 100 : 200;
    expect((await valid(session.id)).map((s) => s.weight)).toEqual([winner, winner, winner]);
  });

  it("quando o treino mudou desde que a página abriu, então recusa sem gravar nada", async () => {
    const { exercise, session, sets, input } = await scenario();
    await updateSetAction({ setId: sets[1].id, weight: 85, reps: 8 });
    await addSetAction({ sessionId: session.id, exerciseId: exercise.id, weight: 70, reps: 8 });
    const before = await rows(session.id);

    expect(await saveSessionAction(input)).toEqual(CONFLICT);

    expect(await rows(session.id)).toEqual(before);
  });

  it("quando a série adicionada já foi removida, então um reenvio atrasado não a traz de volta", async () => {
    const { session, sets, input } = await scenario();
    const all = sets.map((s) => ({ id: s.id, weight: 80, reps: 8 }));
    const onlyAdd = { ...input, kept: all };
    await saveSessionAction(onlyAdd);
    await saveSessionAction({ sessionId: session.id, baseSetIds: (await valid(session.id)).map((s) => s.id), kept: all, added: [] });
    const before = await rows(session.id);

    expect(await saveSessionAction(onlyAdd)).toEqual(CONFLICT);

    expect(await rows(session.id)).toEqual(before);
  });

  it("quando o treino ou o exercício é de outro usuário, então não acha e não grava", async () => {
    const victim = await scenario();
    const attacker = await scenario();
    const custom = await createExercise({ ownerUserId: victim.user.id });
    const before = [await rows(victim.session.id), await rows(attacker.session.id)];

    expect(await saveSessionAction(victim.input)).toEqual(NOT_FOUND);
    expect(await saveSessionAction({ ...attacker.input, added: [{ ...attacker.input.added[0], exerciseId: custom.id }] })).toEqual(NOT_FOUND);
    // Séries da vítima apontadas dentro do treino do próprio atacante.
    expect(await saveSessionAction({ ...victim.input, sessionId: attacker.session.id })).toEqual(CONFLICT);

    expect([await rows(victim.session.id), await rows(attacker.session.id)]).toEqual(before);
  });

  it("quando a entrada é inválida, então recusa sem gravar", async () => {
    const { session, sets, input } = await scenario();
    const before = await rows(session.id);
    const [kept] = input.kept;

    for (const bad of [
      { kept: [], added: [] },
      { kept: [{ ...kept, reps: 0 }] },
      { kept: [{ ...kept, weight: 1001 }] },
      { kept: [{ ...kept, weight: NaN }] },
      { kept: [kept, kept] },
      { kept: [{ ...kept, id: randomUUID() }] },
      { added: [input.added[0], input.added[0]] },
      { baseSetIds: [sets[0].id, sets[0].id] },
      { sessionId: "x" },
    ]) {
      expect(await saveSessionAction({ ...input, ...bad })).toMatchObject({ ok: false, error: expect.stringContaining("Treino inválido") });
    }

    expect(await rows(session.id)).toEqual(before);
  });

  it("quando a assinatura não está ativa, então recusa sem gravar", async () => {
    const { user } = await createSubscribedUser("canceled");
    const session = await createSession(user.id);
    const set = await createSet(session.id, (await createExercise()).id);
    signIn(user.clerkId);

    expect(await saveSessionAction({ sessionId: session.id, baseSetIds: [set.id], kept: [{ id: set.id, weight: 99, reps: 8 }], added: [] })).toMatchObject({ ok: false });

    expect(await rows(session.id)).toMatchObject([{ weight: 80, voidedAt: null }]);
  });
});
