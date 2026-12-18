import type { ErrorEvent } from "@sentry/nextjs";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { saveRoutineAction } from "@/app/(app)/actions";
import { db, routines } from "@/db";
import { scrub } from "@/lib/sentry";
import { createExercise, createSubscribedUser } from "./helpers/factories";
import { sentryMock, signIn } from "./helpers/mocks";

// O Drizzle põe o SQL e os parâmetros na mensagem do erro. Nada disso pode aparecer na tela nem sair para o Sentry.

const GENERIC = { ok: false, error: "Não foi possível salvar os treinos. Tente de novo." };

async function subscriber() {
  const { user } = await createSubscribedUser("active");
  signIn(user.clerkId);
  return user;
}

const routineRows = (userId: string) => db.select().from(routines).where(eq(routines.userId, userId));
const day = (id: string, extra = {}) => ({ title: "", exercises: [{ id, plannedSets: 3, ...extra }] });

describe("saveRoutineAction: erro que não é de regra", () => {
  it("quando o banco recusa a renomeação, então o usuário vê um texto genérico e o erro vai para o Sentry sem os parâmetros", async () => {
    const user = await subscriber();
    const exercise = await createExercise({ ownerUserId: user.id, name: "Rosca" });
    // Falha real do banco, com a consulta e os parâmetros na mensagem.
    await db.execute(sql`alter table exercises add constraint test_refuse check (name <> 'Nome particular')`);
    try {
      expect(await saveRoutineAction([day(exercise.id, { name: "Nome particular" })])).toEqual(GENERIC);
    } finally {
      await db.execute(sql`alter table exercises drop constraint test_refuse`);
    }

    expect(await routineRows(user.id)).toHaveLength(0);
    expect(sentryMock.captureException).toHaveBeenCalledTimes(1);
    const err = sentryMock.captureException.mock.calls[0][0] as Error;
    // O cenário só vale se a mensagem original de fato carrega o dado.
    expect(err.message).toContain("Nome particular");
    const sent = scrub({ type: undefined, exception: { values: [{ type: err.name, value: err.message }] } } as ErrorEvent);
    expect(JSON.stringify(sent)).not.toContain("Nome particular");
  });

  it("quando o banco recusa a gravação da rotina, então o usuário vê um texto genérico e nada é salvo", async () => {
    const user = await subscriber();
    const exercise = await createExercise();
    await db.execute(sql`alter table routine_exercises add constraint test_refuse check (planned_sets <> 3)`);
    try {
      expect(await saveRoutineAction([day(exercise.id)], { baseVersion: 0 })).toEqual(GENERIC);
    } finally {
      await db.execute(sql`alter table routine_exercises drop constraint test_refuse`);
    }

    expect(await routineRows(user.id)).toHaveLength(0);
    expect(sentryMock.captureException).toHaveBeenCalledTimes(1);

    // A falha não gasta a versão: repetir o mesmo salvamento funciona.
    expect(await saveRoutineAction([day(exercise.id)], { baseVersion: 0 })).toMatchObject({ ok: true, data: { version: 1 } });
  });
});

describe("saveRoutineAction: erro de regra mantém o texto", () => {
  it("quando a rotina mudou em outra aba, então explica e não vira erro no Sentry", async () => {
    await subscriber();
    const exercise = await createExercise();
    expect(await saveRoutineAction([day(exercise.id)], { baseVersion: 0 })).toMatchObject({ ok: true });

    expect(await saveRoutineAction([day(exercise.id)], { baseVersion: 0 })).toEqual({
      ok: false,
      error: "Seus treinos mudaram desde que você abriu a página. Recarregue para ver a versão atual.",
    });
    expect(sentryMock.captureException).not.toHaveBeenCalled();
  });

  it("quando renomeia exercício de outro usuário, então 'Exercício inválido na rotina.' e não vira erro no Sentry", async () => {
    const { user: other } = await createSubscribedUser("active");
    const theirs = await createExercise({ ownerUserId: other.id });
    await subscriber();

    expect(await saveRoutineAction([day(theirs.id, { name: "Meu agora" })])).toEqual({ ok: false, error: "Exercício inválido na rotina." });
    expect(sentryMock.captureException).not.toHaveBeenCalled();
  });
});
