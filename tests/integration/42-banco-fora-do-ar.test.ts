import { randomUUID } from "node:crypto";
import { neonConfig } from "@neondatabase/serverless";
import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import {
  addSetAction,
  createTelegramLinkAction,
  deleteAccountAction,
  openBillingPortalAction,
  saveRoutineAction,
  saveSettingsAction,
  startCheckoutAction,
} from "@/app/(app)/actions";
import { GET } from "@/app/assinar/sucesso/route";
import { db, setEntries } from "@/db";
import { getCatalog, getDashboard, getSettings } from "@/lib/data";
import { SERVICE_UNAVAILABLE, SERVICE_UNAVAILABLE_DIGEST } from "@/lib/db-errors";
import { createExercise, createSession, createSubscribedUser } from "./helpers/factories";
import { clerkMock, sentryMock, signIn } from "./helpers/mocks";
import { request } from "./helpers/requests";

// Limite mensal do Neon atingido: o Neon responde 402 a toda consulta. Só essa resposta é simulada; o driver, o Drizzle
// e as actions são os reais.

const originalFetch = neonConfig.fetchFunction;
const quotaExceeded = () =>
  new Response(JSON.stringify({ message: "Your account or project has exceeded the compute time quota. Upgrade your plan to increase limits." }), { status: 402 });

/** Derruba o banco depois de `queries` consultas atendidas. */
function takeDatabaseDown(queries = 0) {
  let left = queries;
  neonConfig.fetchFunction = async (...args: Parameters<typeof fetch>) => (left-- > 0 ? (originalFetch ?? fetch)(...args) : quotaExceeded());
}
const bringDatabaseBack = () => void (neonConfig.fetchFunction = originalFetch);
afterEach(bringDatabaseBack);

async function subscriber() {
  const { user } = await createSubscribedUser("active");
  signIn(user.clerkId);
  return user;
}

const OUTAGE = { ok: false, error: SERVICE_UNAVAILABLE };
const UUID = "00000000-0000-4000-8000-000000000000";

describe("banco fora do ar", () => {
  it.each([
    ["salvar treinos", () => saveRoutineAction([{ title: "", exercises: [] }])],
    ["adicionar série", () => addSetAction({ sessionId: UUID, exerciseId: UUID, weight: 10, reps: 5 })],
    ["salvar preferências", () => saveSettingsAction({ timezone: "UTC", reminderTime: "", trainingDays: [1], weightIncrementKg: 2 })],
    ["conectar Telegram", () => createTelegramLinkAction()],
    ["assinar", () => startCheckoutAction({ plan: "monthly" })],
    ["abrir assinatura", () => openBillingPortalAction()],
  ])("quando o usuário tenta %s, então recebe o aviso em vez de um erro", async (_, action) => {
    await subscriber();
    takeDatabaseDown();
    expect(await action()).toEqual(OUTAGE);
  });

  it("quando o banco cai no meio do salvamento dos treinos, então recebe o aviso e o erro vai para o Sentry", async () => {
    await subscriber();
    const exercise = await createExercise();
    // Usuário e assinatura são lidos; a gravação já encontra o banco fora.
    takeDatabaseDown(2);
    expect(await saveRoutineAction([{ title: "", exercises: [{ id: exercise.id, plannedSets: 3 }] }], { baseVersion: 0 })).toEqual(OUTAGE);
    expect(sentryMock.captureException).toHaveBeenCalledTimes(1);
  });

  it("quando o usuário pede para apagar a conta, então recebe o aviso e o login não é apagado", async () => {
    await subscriber();
    takeDatabaseDown();
    expect(await deleteAccountAction()).toEqual(OUTAGE);
    expect(clerkMock.deleteUser).not.toHaveBeenCalled();
  });

  it("quando o banco volta, então repetir a mesma série grava uma só", async () => {
    const user = await subscriber();
    const session = await createSession(user.id);
    const exercise = await createExercise();
    const input = { sessionId: session.id, exerciseId: exercise.id, weight: 90, reps: 5, idempotencyKey: randomUUID() };
    takeDatabaseDown();
    expect(await addSetAction(input)).toEqual(OUTAGE);
    bringDatabaseBack();

    expect(await addSetAction(input)).toMatchObject({ ok: true });
    expect(await addSetAction(input)).toMatchObject({ ok: true });
    expect(await db.select().from(setEntries).where(eq(setEntries.sessionId, session.id))).toHaveLength(1);
  });

  it.each([
    ["painel", getDashboard],
    ["configurações", getSettings],
    ["catálogo", getCatalog],
  ])("quando a página lê %s, então o erro leva o digest da tela de aviso", async (_, read) => {
    await subscriber();
    for (const queries of [0, 1]) {
      takeDatabaseDown(queries);
      await expect(read()).rejects.toMatchObject({ digest: SERVICE_UNAVAILABLE_DIGEST });
    }
  });

  it("quando o cliente volta do pagamento, então vai para Configurações em vez de uma página de erro", async () => {
    await subscriber();
    takeDatabaseDown();
    const res = await GET(request("/assinar/sucesso"));
    expect(res!.headers.get("location")).toMatch(/\/settings\?checkout=success$/);
    expect(sentryMock.captureException).toHaveBeenCalledTimes(1);
  });
});
