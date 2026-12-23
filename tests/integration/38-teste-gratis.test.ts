import { randomUUID } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { startCheckoutAction } from "@/app/(app)/actions";
import { POST } from "@/app/api/webhooks/stripe/route";
import { trialOffered } from "@/lib/data/load";
import { userHasAccess } from "@/lib/services/access";
import { lifecycleEmails } from "@/trigger/lifecycle-emails";
import { createSubscription, createUser } from "./helpers/factories";
import { clerkState, putSubscription, resendCalls, signIn, stripeMock, stripeState } from "./helpers/mocks";
import { stripeEvent, stripeWebhookRequest } from "./helpers/requests";
import { runTask, withStripeTasks } from "./helpers/tasks";

// Teste grátis de 14 dias: só a primeira assinatura da conta, decidido no servidor dentro da trava do checkout.

const DAY = 86_400_000;
const unix = (ms: number) => Math.floor(ms / 1000);

const checkout = (plan: "monthly" | "annual", idempotencyKey = randomUUID()) => startCheckoutAction({ plan, idempotencyKey });
const createdParams = () => stripeMock.checkout.sessions.create.mock.calls.map(([params]) => params as Record<string, unknown>);
const openSessions = () => [...stripeState.sessions.values()].filter((s) => s.status === "open");

const TRIAL = {
  payment_method_collection: "always",
  subscription_data: { trial_period_days: 14, trial_settings: { end_behavior: { missing_payment_method: "cancel" } } },
};

async function signedIn(overrides: Parameters<typeof createUser>[0] = {}) {
  const user = await createUser(overrides);
  signIn(user.clerkId);
  return user;
}

describe("checkout com teste grátis", () => {
  it.each(["monthly", "annual"] as const)("quando a conta nunca teve assinatura (%s), então o Checkout pede 14 dias de teste e o cartão", async (plan) => {
    await signedIn();

    const result = await checkout(plan);

    expect(result).toMatchObject({ ok: true, data: { url: expect.stringContaining("checkout.stripe.test") } });
    expect(stripeMock.checkout.sessions.create).toHaveBeenCalledTimes(1);
    expect(createdParams()[0]).toMatchObject({ ...TRIAL, metadata: expect.objectContaining({ plan, trial: "14" }) });
  });

  it("quando a conta já tem uma assinatura cancelada no banco, então o Checkout cobra na hora, sem teste", async () => {
    const user = await signedIn();
    await createSubscription(user.id, { status: "canceled", currentPeriodEnd: new Date(Date.now() - DAY) });

    const result = await checkout("monthly");

    expect(result).toMatchObject({ ok: true });
    const [params] = createdParams();
    expect(params).toMatchObject({ payment_method_collection: "always", metadata: expect.objectContaining({ trial: "0" }) });
    expect(params.subscription_data).toBeUndefined();
  });

  it("quando o cliente teve uma assinatura que só o Stripe conhece (cancelada, sem linha no banco), então sem teste", async () => {
    await signedIn({ stripeCustomerId: "cus_old" });
    putSubscription({ id: "sub_old", customer: "cus_old", status: "canceled", created: unix(Date.now() - 90 * DAY) });

    const result = await checkout("annual");

    expect(result).toMatchObject({ ok: true });
    expect(stripeMock.subscriptions.list).toHaveBeenCalledWith(expect.objectContaining({ customer: "cus_old", status: "all" }));
    expect(createdParams()[0].subscription_data).toBeUndefined();
  });

  it("quando 2 checkouts chegam juntos (2 abas), então fica 1 só Session aberta, com teste", async () => {
    const user = await signedIn();

    const results = await Promise.all([checkout("monthly"), checkout("monthly")]);

    expect(results.every((r) => r.ok)).toBe(true);
    expect(openSessions()).toHaveLength(1);
    expect(openSessions()[0].metadata).toMatchObject({ plan: "monthly", trial: "14" });
    expect(new Set(results.map((r) => (r as { data: { url: string } }).data.url))).toEqual(new Set([openSessions()[0].url]));
    expect(await userHasAccess(user.id)).toBe(false);
  });

  it("quando a mesma tentativa chega 2 vezes, então só 1 Session é criada, com teste", async () => {
    await signedIn();
    const key = randomUUID();

    const first = await checkout("monthly", key);
    const second = await checkout("monthly", key);

    expect(second).toEqual(first);
    expect(stripeMock.checkout.sessions.create).toHaveBeenCalledTimes(1);
    expect(stripeState.sessions.size).toBe(1);
    expect(createdParams()[0]).toMatchObject(TRIAL);
  });

  it("quando o Stripe falha no meio e a pessoa tenta de novo, então 1 só Session é criada, ainda com teste", async () => {
    await signedIn();
    const key = randomUUID();
    stripeState.fail.set("checkout.sessions.create", new Error("stripe down"));

    expect(await checkout("monthly", key)).toMatchObject({ ok: false });
    stripeState.fail.clear();
    const retried = await checkout("monthly", key);

    expect(retried).toMatchObject({ ok: true, data: { url: expect.stringContaining("checkout.stripe.test") } });
    expect(stripeState.sessions.size).toBe(1);
    expect(openSessions()[0].metadata).toMatchObject({ trial: "14" });
  });

  it("quando a Session aberta não tem teste (aberta antes do teste existir) e a conta tem direito, então ela é expirada e outra abre com teste", async () => {
    const user = await signedIn({ stripeCustomerId: "cus_pre" });
    await stripeMock.checkout.sessions.create({ customer: "cus_pre", metadata: { plan: "monthly" } }, { idempotencyKey: "old-attempt" });

    const result = await checkout("monthly");

    expect(result).toMatchObject({ ok: true });
    expect(openSessions()).toHaveLength(1);
    expect(openSessions()[0].metadata).toMatchObject({ trial: "14" });
    expect(await userHasAccess(user.id)).toBe(false);
  });
});

describe("acesso durante e depois do teste (webhook do Stripe)", () => {
  const send = (id: string) => withStripeTasks(() => POST(stripeWebhookRequest(stripeEvent("customer.subscription.updated", { id, object: "subscription" }))));

  async function trialing() {
    const user = await createUser({ stripeCustomerId: "cus_trial" });
    const start = Date.now() - 14 * DAY + 60_000;
    const trialEnd = unix(start + 14 * DAY);
    putSubscription({
      id: "sub_trial",
      customer: "cus_trial",
      status: "trialing",
      trial_end: trialEnd,
      created: unix(start),
      items: { data: [{ price: { id: process.env.STRIPE_PRICE_MONTHLY! }, current_period_start: unix(start), current_period_end: trialEnd }] },
    } as never);
    await send("sub_trial");
    return { user, trialEnd };
  }

  /** O fim do teste: o Stripe abre o primeiro período pago em trial_end e muda o status. */
  const endTrial = (trialEnd: number, status: string) => {
    const sub = stripeState.subscriptions.get("sub_trial")!;
    sub.status = status;
    sub.items = { data: [{ price: { id: process.env.STRIPE_PRICE_MONTHLY! }, current_period_start: trialEnd, current_period_end: trialEnd + 30 * 86_400 }] } as never;
  };

  it("trialing dentro do prazo libera o acesso", async () => {
    const { user } = await trialing();
    expect(await userHasAccess(user.id)).toBe(true);
  });

  it("quando a primeira cobrança depois do teste falha (past_due), então o acesso é cortado na hora; pagar a fatura devolve", async () => {
    const { user, trialEnd } = await trialing();

    endTrial(trialEnd, "past_due");
    await send("sub_trial");
    expect(await userHasAccess(user.id)).toBe(false);

    stripeState.subscriptions.get("sub_trial")!.status = "active";
    await send("sub_trial");
    expect(await userHasAccess(user.id)).toBe(true);
  });

  it("quando uma renovação seguinte falha, então continua com os 7 dias de carência", async () => {
    const { user, trialEnd } = await trialing();
    endTrial(trialEnd, "active");
    await send("sub_trial");

    const sub = stripeState.subscriptions.get("sub_trial")!;
    const renewal = trialEnd + 30 * 86_400;
    sub.status = "past_due";
    sub.items = { data: [{ price: { id: process.env.STRIPE_PRICE_MONTHLY! }, current_period_start: renewal, current_period_end: renewal + 30 * 86_400 }] } as never;
    await send("sub_trial");

    expect(await userHasAccess(user.id)).toBe(true);
  });

  it("quando a pessoa com teste cancelado volta ao Checkout, então não ganha outro teste", async () => {
    const { user } = await trialing();
    stripeState.subscriptions.get("sub_trial")!.status = "canceled";
    await send("sub_trial");
    signIn(user.clerkId);

    expect(await checkout("monthly")).toMatchObject({ ok: true });
    expect(createdParams()[0].subscription_data).toBeUndefined();
  });
});

describe("e-mail da primeira cobrança recusada", () => {
  beforeAll(() => {
    process.env.RESEND_API_KEY ??= "re_test";
    process.env.EMAIL_FROM ??= "Iron AI <contato@example.com>";
    process.env.EMAIL_UNSUBSCRIBE_SECRET ??= "unsubscribe-secret-test";
    process.env.CLERK_SECRET_KEY ??= "sk_test_fake";
    process.env.EMAIL_SEND_INTERVAL_MS = "0";
  });

  it("quando o teste acabou e a cobrança foi recusada, então o e-mail diz que o acesso está suspenso (não que continua)", async () => {
    const now = Date.now();
    const user = await createUser({ stripeCustomerId: "cus_first" });
    clerkState.profiles.set(user.clerkId, { firstName: "Ana", email: `${user.id}@example.com` });
    const trialEnd = new Date(now - 60 * 60_000);
    const sub = await createSubscription(user.id, { status: "past_due", currentPeriodStart: trialEnd, trialEnd });
    putSubscription({ id: sub.stripeSubscriptionId, customer: "cus_first", status: "past_due", latest_invoice: "in_first" });
    stripeMock.invoices.retrieve.mockResolvedValueOnce({ id: "in_first", status: "open", hosted_invoice_url: "https://invoice.stripe.com/i/first" });

    await runTask(lifecycleEmails, { timestamp: new Date(now) });

    expect(resendCalls).toHaveLength(1);
    expect(resendCalls[0].subject).toBe("Não conseguimos cobrar sua assinatura");
    expect(resendCalls[0].text).toContain("o acesso está suspenso");
    expect(resendCalls[0].text).not.toContain("continua normal");
    expect(resendCalls[0].html).toContain("https://invoice.stripe.com/i/first");
  });
});

describe("oferta do teste grátis nas páginas (/assinar e Configurações)", () => {
  it("quando a conta nunca teve assinatura (no banco nem no Stripe), então o teste é oferecido", async () => {
    expect(await trialOffered(await createUser())).toBe(true);
    expect(await trialOffered(await createUser({ stripeCustomerId: "cus_new" }))).toBe(true);
  });

  it("quando só o Stripe conhece uma assinatura antiga, então o teste não é prometido (o Checkout também não daria)", async () => {
    const user = await createUser({ stripeCustomerId: "cus_old" });
    putSubscription({ id: "sub_old", customer: "cus_old", status: "canceled", created: unix(Date.now() - 90 * DAY) });

    expect(await trialOffered(user)).toBe(false);
  });

  it("quando o Stripe não responde, então o teste não é prometido", async () => {
    const user = await createUser({ stripeCustomerId: "cus_new" });
    stripeState.fail.set("subscriptions.list", new Error("boom"));

    expect(await trialOffered(user)).toBe(false);
  });
});
