import { eq } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import { db, emailLog, subscriptions, telegramLinks, users } from "@/db";
import { lifecycleEmails } from "@/trigger/lifecycle-emails";
import { createSession, createSubscription, createUser, linkTelegram } from "./helpers/factories";
import { clerkState, putSubscription, resendCalls, stripeMock } from "./helpers/mocks";
import { runTask } from "./helpers/tasks";

// E-mails de ciclo de vida (ativação, inatividade, pagamento recusado): a task roda pelo `run`, contra o banco real,
// com Clerk, Resend e Stripe simulados.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

beforeAll(() => {
  process.env.RESEND_API_KEY ??= "re_test";
  process.env.EMAIL_FROM ??= "Iron AI <contato@example.com>";
  process.env.EMAIL_UNSUBSCRIBE_SECRET ??= "unsubscribe-secret-test";
  process.env.CLERK_SECRET_KEY ??= "sk_test_fake";
  process.env.EMAIL_SEND_INTERVAL_MS = "0";
  // Fixo aqui: o .env local e o CI usam nomes de bot diferentes.
  process.env.TELEGRAM_BOT_USERNAME = "iron_test_bot";
});

type Result = { sent: number; skipped: number; failed: number };
const run = (now: number) =>
  runTask<{ timestamp: Date }, { payment: Result; activation: Result; inactive: Result }>(lifecycleEmails, { timestamp: new Date(now) });
const rows = async (userId: string) =>
  (await db.select().from(emailLog).where(eq(emailLog.userId, userId))).map((r) => `${r.kind}:${r.status}`).sort();

const linkedAgo = (userId: string, ms: number) =>
  db.update(telegramLinks).set({ linkedAt: new Date(Date.now() - ms) }).where(eq(telegramLinks.userId, userId));

/** Usuário com perfil na Clerk falsa. */
async function person(overrides: Partial<typeof users.$inferInsert> = {}) {
  const user = await createUser(overrides);
  clerkState.profiles.set(user.clerkId, { firstName: "Ana", email: `${user.id}@example.com` });
  return user;
}

describe("lifecycle-emails: ativação", () => {
  it("quando assinou há 2h e não conectou o Telegram, então recebe a etapa 1 com link para o painel, sem descadastro", async () => {
    const now = Date.now();
    const user = await person();
    await createSubscription(user.id, { startedAt: new Date(now - 2 * HOUR) });

    const result = await run(now);

    expect(result.activation).toEqual({ sent: 1, skipped: 0, failed: 0 });
    const [call] = resendCalls;
    expect(call.subject).toBe("Falta um passo: conectar o Telegram");
    expect(call.html).toContain("/dashboard?utm_source=email&amp;utm_medium=activation&amp;utm_campaign=step_1");
    expect(call.idempotencyKey).toBe(`activation-${user.id}-1`);
    expect(call.headers?.["List-Unsubscribe"]).toBeUndefined();
    expect(call.text).not.toContain("Para não receber mais");
    expect(await rows(user.id)).toEqual(["activation_1:sent"]);
  });

  it("segue 1h → 24h → 72h e não repete", async () => {
    const now = Date.now();
    const user = await person();
    await createSubscription(user.id, { startedAt: new Date(now - 2 * HOUR) });

    await run(now);
    await run(now + 10 * 60_000);
    await run(now + 23 * HOUR);
    await run(now + 71 * HOUR);

    expect(await rows(user.id)).toEqual(["activation_1:sent", "activation_2:sent", "activation_3:sent"]);
    expect(resendCalls).toHaveLength(3);
  });

  it("quando já conectou o Telegram, ou não tem assinatura paga, então não recebe", async () => {
    const now = Date.now();
    const linked = await person();
    await createSubscription(linked.id, { startedAt: new Date(now - 2 * HOUR) });
    await linkTelegram(linked.id);
    const canceled = await person();
    await createSubscription(canceled.id, { status: "canceled", startedAt: new Date(now - 2 * HOUR) });

    expect((await run(now)).activation).toEqual({ sent: 0, skipped: 0, failed: 0 });
    expect(resendCalls).toHaveLength(0);
  });

  it("quando o período pago já acabou ou o início da assinatura é desconhecido, então não recebe", async () => {
    const now = Date.now();
    const lapsed = await person();
    await createSubscription(lapsed.id, { startedAt: new Date(now - 2 * HOUR), currentPeriodEnd: new Date(now - HOUR) });
    const unknownStart = await person();
    await createSubscription(unknownStart.id, { currentPeriodStart: new Date(now - 2 * HOUR) });

    expect((await run(now)).activation).toEqual({ sent: 0, skipped: 0, failed: 0 });
  });

  it("quando se descadastrou do marketing, então ainda recebe: ativação é e-mail de serviço", async () => {
    const now = Date.now();
    const user = await person({ marketingOptOutAt: new Date(now - DAY) });
    await createSubscription(user.id, { startedAt: new Date(now - 2 * HOUR) });

    expect((await run(now)).activation.sent).toBe(1);
  });
});

describe("lifecycle-emails: inatividade", () => {
  it("quando o último treino foi há 8 dias, então recebe a etapa 1 com descadastro e link para o bot", async () => {
    const now = Date.now();
    const user = await person();
    await createSubscription(user.id);
    await linkTelegram(user.id);
    await createSession(user.id, { startedAt: new Date(now - 8 * DAY) });
    // Vinculou antes do treino: a última atividade é o treino.
    await linkedAgo(user.id, 20 * DAY);

    const result = await run(now);

    expect(result.inactive).toEqual({ sent: 1, skipped: 0, failed: 0 });
    const [call] = resendCalls;
    expect(call.subject).toBe("Uma semana sem treino registrado");
    expect(call.text).toContain("Faz 8 dias desde o seu último treino");
    expect(call.html).toContain("https://t.me/iron_test_bot");
    expect(call.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(await rows(user.id)).toEqual(["inactive_1:sent"]);
  });

  it("quando conectou há 8 dias e nunca treinou, então recebe o convite para o primeiro treino", async () => {
    const now = Date.now();
    const user = await person();
    await createSubscription(user.id);
    await linkTelegram(user.id);
    await linkedAgo(user.id, 8 * DAY);

    await run(now);

    expect(resendCalls[0].subject).toBe("Bora registrar o primeiro treino?");
  });

  it("quando treinou de novo, então a sequência recomeça do zero na próxima pausa", async () => {
    const now = Date.now();
    const user = await person();
    await createSubscription(user.id);
    await linkTelegram(user.id);
    await linkedAgo(user.id, 40 * DAY);
    await createSession(user.id, { startedAt: new Date(now - 8 * DAY) });

    await run(now);
    // Treinou no dia seguinte e parou de novo: 8 dias depois desse treino, nova etapa 1.
    await createSession(user.id, { startedAt: new Date(now + DAY) });
    await run(now + 9 * DAY);

    expect(await rows(user.id)).toEqual(["inactive_1:sent", "inactive_1:sent"]);
    expect(resendCalls).toHaveLength(2);
    expect(resendCalls[0].idempotencyKey).not.toBe(resendCalls[1].idempotencyKey);
  });

  it("quando treinou recentemente, descadastrou-se ou está sem Telegram, então não recebe", async () => {
    const now = Date.now();
    const recent = await person();
    await createSubscription(recent.id);
    await linkTelegram(recent.id);
    await createSession(recent.id, { startedAt: new Date(now - 2 * DAY) });
    const optedOut = await person({ marketingOptOutAt: new Date(now - DAY) });
    await createSubscription(optedOut.id);
    await linkTelegram(optedOut.id);
    await linkedAgo(optedOut.id, 10 * DAY);

    expect((await run(now)).inactive).toEqual({ sent: 0, skipped: 0, failed: 0 });
  });
});

describe("lifecycle-emails: pagamento recusado", () => {
  async function pastDue(now: number, periodStartAgo: number) {
    const user = await person({ stripeCustomerId: `cus_${crypto.randomUUID()}` });
    const sub = await createSubscription(user.id, { status: "past_due", currentPeriodStart: new Date(now - periodStartAgo) });
    putSubscription({ id: sub.stripeSubscriptionId, customer: user.stripeCustomerId!, status: "past_due", latest_invoice: "in_open" });
    return { user, sub };
  }

  it("quando a renovação falhou, então recebe o link da fatura em aberto, sem descadastro", async () => {
    const now = Date.now();
    const { user } = await pastDue(now, HOUR);
    stripeMock.invoices.retrieve.mockResolvedValueOnce({ id: "in_open", status: "open", hosted_invoice_url: "https://invoice.stripe.com/i/test" });

    const result = await run(now);

    expect(result.payment).toEqual({ sent: 1, skipped: 0, failed: 0 });
    const [call] = resendCalls;
    expect(call.subject).toBe("Não conseguimos renovar sua assinatura");
    expect(call.html).toContain("https://invoice.stripe.com/i/test");
    expect(call.headers?.["List-Unsubscribe"]).toBeUndefined();
    expect(await rows(user.id)).toEqual(["payment_1:sent"]);
  });

  it("sem fatura em aberto, então o link vai para as configurações; 4 dias depois vem o segundo aviso", async () => {
    const now = Date.now();
    const { user } = await pastDue(now, HOUR);
    const paid = { id: "in_open", status: "paid", hosted_invoice_url: null };
    stripeMock.invoices.retrieve.mockResolvedValueOnce(paid).mockResolvedValueOnce(paid);

    await run(now);
    await run(now + 4 * DAY);

    expect(resendCalls).toHaveLength(2);
    expect(resendCalls[0].html).toContain("/settings?utm_source=email");
    expect(resendCalls[1].subject).toBe("Seu acesso ao Iron AI termina em breve");
    expect(await rows(user.id)).toEqual(["payment_1:sent", "payment_2:sent"]);
  });

  it("quando a carência de 7 dias já acabou, então não recebe", async () => {
    const now = Date.now();
    await pastDue(now, 7 * DAY + HOUR);

    // A late run (scheduled 2h ago) would still see the episode inside the 7 days; access is checked on the real clock.
    expect((await run(now - 2 * HOUR)).payment).toEqual({ sent: 0, skipped: 0, failed: 0 });
  });

  it("quando já pagou, então não recebe", async () => {
    const now = Date.now();
    const { user } = await pastDue(now, HOUR);
    await db.update(subscriptions).set({ status: "active" }).where(eq(subscriptions.userId, user.id));

    expect((await run(now)).payment).toEqual({ sent: 0, skipped: 0, failed: 0 });
  });
});
