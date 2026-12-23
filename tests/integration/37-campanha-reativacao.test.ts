import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db, emailLog, users } from "@/db";
import { runWinback, winbackPayload } from "@/trigger/winback";
import { createSubscription, createUser } from "./helpers/factories";
import { clerkMock, clerkState, resendCalls, resendState } from "./helpers/mocks";

// Campanha de reativação: roda contra o banco real, com Clerk e Resend simulados.

const DAY = 86_400_000;
const STEP_1 = Date.parse("2026-12-22T12:00:00-03:00");
const STEP_2 = Date.parse("2027-01-04T12:00:00-03:00");
const STEP_3 = Date.parse("2027-01-07T12:00:00-03:00");

beforeAll(() => {
  process.env.RESEND_API_KEY ??= "re_test";
  process.env.EMAIL_FROM ??= "Iron AI <contato@example.com>";
  process.env.EMAIL_UNSUBSCRIBE_SECRET ??= "unsubscribe-secret-test";
  process.env.CLERK_SECRET_KEY ??= "sk_test_fake";
  process.env.EMAIL_SEND_INTERVAL_MS = "0";
});

async function lead(overrides: Partial<typeof users.$inferInsert> = {}) {
  const user = await createUser({ createdAt: new Date(STEP_1 - 60 * DAY), ...overrides });
  clerkState.profiles.set(user.clerkId, { firstName: "Ana", email: `${user.id}@example.com` });
  return user;
}
const farewellLead = async () => {
  const user = await lead();
  await db.insert(emailLog).values({ userId: user.id, kind: "cart_3", status: "sent" });
  return user;
};
const send = (step: 1 | 2 | 3, now: number, exclude: string[] = []) => runWinback(winbackPayload.parse({ step, dryRun: false, exclude }), now);
const log = async (userId: string) => (await db.select().from(emailLog).where(eq(emailLog.userId, userId))).map((r) => `${r.kind}:${r.status}`).sort();
const result = (sent: number, skipped = 0, failed = 0) => ({ dryRun: false, sent, skipped, failed });

describe("winback-campaign", () => {
  it("sem dryRun no payload, só simula: lista quem receberia e não envia nem grava", async () => {
    const user = await lead();

    const out = await runWinback(winbackPayload.parse({ step: 1 }), STEP_1);

    expect(out).toEqual({ dryRun: true, windowOpen: true, total: 1, recipients: [{ userId: user.id, clerkId: user.clerkId, group: "fresh" }] });
    expect(resendCalls).toHaveLength(0);
    expect(await db.select().from(emailLog)).toHaveLength(0);
  });

  it("quem nunca recebeu nada recebe as três etapas, com descadastro", async () => {
    const user = await lead();

    expect(await send(1, STEP_1)).toEqual(result(1));
    expect(await send(2, STEP_2)).toEqual(result(1));
    expect(await send(3, STEP_3)).toEqual(result(1));

    expect(await log(user.id)).toEqual(["winback_1:sent", "winback_2:sent", "winback_3:sent"]);
    expect(resendCalls.map((c) => c.subject)).toEqual(["O que faltou?", "Agora dá para testar o Iron AI de graça", "Encerrando por aqui"]);
    expect(resendCalls.map((c) => c.idempotencyKey)).toEqual([1, 2, 3].map((s) => `winback-${user.id}-${s}`));
    for (const call of resendCalls) expect(call.headers?.["List-Unsubscribe"]).toContain(`/api/email/unsubscribe?u=${user.id}&t=`);
    expect(resendCalls[1].text).not.toContain("não escreveria mais");
    expect(resendCalls[2].text).toContain("utm_medium=winback");
  });

  it("quem já recebeu o último e-mail da recuperação recebe as três etapas, com o primeiro texto adaptado", async () => {
    const user = await farewellLead();

    expect(await send(1, STEP_1)).toEqual(result(1));
    expect(await send(2, STEP_2)).toEqual(result(1));
    expect(await send(3, STEP_3)).toEqual(result(1));
    expect(await log(user.id)).toEqual(["cart_3:sent", "winback_1:sent", "winback_2:sent", "winback_3:sent"]);
    expect(resendCalls[0].text).toContain("Eu tinha dito que não escreveria mais");
    expect(resendCalls[1].text).not.toContain("não escreveria mais");
  });

  it("o texto segue o grupo relido antes do envio: o cart_3 pendente concluído no meio da execução vira despedida", async () => {
    const user = await lead();
    await db.insert(emailLog).values({ userId: user.id, kind: "cart_3", status: "pending" });
    // A busca dos contatos na Clerk roda entre a lista de candidatos e a checagem final: o cart_3 é concluído ali.
    const original = clerkMock.getUserList.getMockImplementation()!;
    clerkMock.getUserList.mockImplementationOnce(async (args) => {
      await db.update(emailLog).set({ status: "sent" }).where(eq(emailLog.userId, user.id));
      return original(args);
    });

    expect(await send(1, STEP_1)).toEqual(result(1));
    expect(resendCalls[0].text).toContain("Eu tinha dito que não escreveria mais");
  });

  it("não envia para assinante (mesmo cancelado ou em teste), cortesia ou descadastrado", async () => {
    await createSubscription((await lead()).id, { status: "canceled" });
    await createSubscription((await lead()).id, { status: "trialing" });
    await lead({ complimentary: true });
    await lead({ marketingOptOutAt: new Date() });

    expect(await send(1, STEP_1)).toEqual(result(0));
    expect(resendCalls).toHaveLength(0);
  });

  it("envia para conta nova e para quem está na recuperação automática", async () => {
    const after = await lead({ createdAt: new Date(STEP_1 + DAY) });
    const recent = await lead({ createdAt: new Date(STEP_1 - 5 * DAY) });
    const inCart = await lead();
    await db.insert(emailLog).values({ userId: inCart.id, kind: "cart_1", status: "sent" });

    // Dentro da janela da etapa 1 e depois do cadastro da conta nova.
    expect(await send(1, STEP_1 + 2 * DAY)).toEqual(result(3));
    for (const u of [after, recent]) expect(await log(u.id)).toEqual(["winback_1:sent"]);
    expect(await log(inCart.id)).toEqual(["cart_1:sent", "winback_1:sent"]);
  });

  it("respeita exclude, e um id desconhecido na lista impede o envio", async () => {
    const replied = await lead();
    const other = await lead();

    await expect(send(2, STEP_2, [replied.clerkId, "user_inexistente"])).rejects.toThrow("user_inexistente");
    expect(resendCalls).toHaveLength(0);

    expect(await send(2, STEP_2, [replied.clerkId])).toEqual(result(1));
    expect(resendCalls[0].to).toEqual([`${other.id}@example.com`]);
  });

  it("fora das datas da etapa, não envia", async () => {
    await lead();
    await expect(send(2, STEP_1)).rejects.toThrow("outside its sending dates");
    expect(resendCalls).toHaveLength(0);
  });

  it("rodar 2 vezes, em seguida ou ao mesmo tempo, envia uma vez só", async () => {
    const user = await lead();

    const both = await Promise.all([send(1, STEP_1), send(1, STEP_1)]);
    expect(both.reduce((n, r) => n + ("sent" in r ? r.sent : 0), 0)).toBe(1);
    expect(await send(1, STEP_1)).toEqual(result(0));

    expect(resendCalls).toHaveLength(1);
    expect(await log(user.id)).toEqual(["winback_1:sent"]);
  });

  it("falha transitória do Resend é retomada na execução seguinte, com a mesma chave", async () => {
    const user = await lead();
    resendState.fail.push({ status: 500, name: "internal_server_error" });

    expect(await send(1, STEP_1)).toEqual(result(0, 0, 1));
    expect(await log(user.id)).toEqual(["winback_1:pending"]);
    // O claim guarda a hora do banco: a retomada precisa de um relógio 15 min à frente dela.
    await db.update(emailLog).set({ attemptedAt: new Date(STEP_1 - 3_600_000) }).where(eq(emailLog.userId, user.id));

    expect(await send(1, STEP_1)).toEqual(result(1));
    expect(await log(user.id)).toEqual(["winback_1:sent"]);
    expect(resendCalls.map((c) => c.idempotencyKey)).toEqual([`winback-${user.id}-1`]);
  });
});
