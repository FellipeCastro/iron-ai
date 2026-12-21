import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/webhooks/stripe/route";
import { db, stripeEvents, subscriptions } from "@/db";
import { purge } from "@/trigger/purge";
import { recoverStripeEvents } from "@/trigger/stripe-recovery";
import { createSubscription, createUser } from "./helpers/factories";
import { acceptedJobs, putCharge, putSubscription, sentryMock, stripeMock, stripeState, triggerMock } from "./helpers/mocks";
import { stripeEvent, stripeWebhookRequest } from "./helpers/requests";
import { runTask, stripeTaskCalls, withStripeTasks } from "./helpers/tasks";

// O Stripe recebe 200 assim que o evento é enfileirado e não o reenvia. Se a task falhar em todas as tentativas, é o
// cron `stripe-event-recovery` que precisa trazer o evento de volta.

const MINUTE = 60_000;
const DAY = 86_400_000;
const ago = (ms: number) => new Date(Date.now() - ms);
const deliver = (event: ReturnType<typeof stripeEvent>) => POST(stripeWebhookRequest(event));
const recover = () => runTask<{ timestamp: Date }, { enqueued: number }>(recoverStripeEvents, { timestamp: new Date() });
const eventRow = async (id: string) => (await db.select().from(stripeEvents).where(eq(stripeEvents.eventId, id)))[0];
const receivedAgo = (id: string, ms: number) => db.update(stripeEvents).set({ receivedAt: ago(ms) }).where(eq(stripeEvents.eventId, id));

const subscriptionEvent = () => stripeEvent("customer.subscription.created", { id: "sub_1", object: "subscription" });
const disputeEvent = () => stripeEvent("charge.dispute.created", { id: "dp_1", object: "dispute", charge: "ch_1", reason: "fraudulent", amount: 1000 });

/** O evento chega, o webhook responde 200 e a task falha; `ms` depois ele segue pendente. */
async function failedEvent(event: ReturnType<typeof stripeEvent>, ms: number) {
  stripeState.fail.set("subscriptions.retrieve", new Error("stripe down"));
  stripeState.fail.set("subscriptions.list", new Error("stripe down"));
  await expect(withStripeTasks(() => deliver(event))).rejects.toThrow("stripe down");
  stripeState.fail.clear();
  await receivedAgo(event.id, ms);
  // Esgotadas as tentativas, o Trigger.dev libera a chave: a próxima chamada cria outra run.
  triggerMock.trigger.mockClear();
}

describe("recuperação de eventos do Stripe", () => {
  it("quando o webhook aceita um evento, então guarda o trabalho dele (só ids e códigos)", async () => {
    const event = disputeEvent();
    await deliver(event);
    expect(await eventRow(event.id)).toMatchObject({
      processedAt: null,
      work: { kind: "dispute", chargeId: "ch_1", disputeId: "dp_1", reason: "fraudulent", amount: 1000 },
    });
  });

  it("quando a task esgotou as tentativas, então o cron reenfileira e o evento é concluído", async () => {
    await createUser({ stripeCustomerId: "cus_1" });
    putSubscription({ id: "sub_1", customer: "cus_1", status: "active" });
    const event = subscriptionEvent();
    await failedEvent(event, 60 * MINUTE);
    expect(await db.select().from(subscriptions)).toHaveLength(0);

    expect(await withStripeTasks(recover)).toEqual({ enqueued: 1 });

    expect(triggerMock.trigger).toHaveBeenCalledWith(
      "stripe-event",
      { eventId: event.id, type: event.type, work: { kind: "subscription", subscriptionId: "sub_1" } },
      expect.objectContaining({ idempotencyKey: `idem:global:stripe-${event.id}`, concurrencyKey: "sub_1" }),
    );
    expect(await eventRow(event.id)).toMatchObject({ processedAt: expect.any(Date) });
    expect(await db.select().from(subscriptions)).toMatchObject([{ stripeSubscriptionId: "sub_1", status: "active" }]);
    // Concluído: a próxima hora não o traz de volta.
    expect(await recover()).toEqual({ enqueued: 0 });
  });

  it("quando o evento é recente ou já foi processado, então o cron não mexe nele", async () => {
    const work = { kind: "subscription", subscriptionId: "sub_1" } as const;
    await db.insert(stripeEvents).values([
      { eventId: "evt_recente", type: "x", work, receivedAt: ago(5 * MINUTE) },
      { eventId: "evt_pronto", type: "x", work, receivedAt: ago(DAY), processedAt: ago(DAY) },
      { eventId: "evt_sem_work", type: "x", receivedAt: ago(DAY) },
    ]);
    expect(await recover()).toEqual({ enqueued: 0 });
    expect(triggerMock.trigger).not.toHaveBeenCalled();
  });

  it("quando o cron roda 2 vezes ao mesmo tempo, então usa a mesma chave e a disputa tem efeito 1 vez", async () => {
    const user = await createUser({ stripeCustomerId: "cus_1" });
    await createSubscription(user.id, { stripeSubscriptionId: "sub_1", status: "active" });
    putSubscription({ id: "sub_1", customer: "cus_1", status: "active", created: Math.floor(ago(DAY).getTime() / 1000) });
    putCharge({ id: "ch_1", customer: "cus_1" });
    const event = disputeEvent();
    await failedEvent(event, 60 * MINUTE);

    await withStripeTasks(() => Promise.all([recover(), recover()]));

    expect(stripeTaskCalls()).toHaveLength(1);
    expect(stripeMock.subscriptions.cancel).toHaveBeenCalledTimes(1);
    expect(sentryMock.captureEvent).toHaveBeenCalledTimes(1);
    expect(await db.select().from(subscriptions)).toMatchObject([{ status: "canceled" }]);
    expect(await eventRow(event.id)).toMatchObject({ processedAt: expect.any(Date) });
  });

  it("quando um enfileiramento falha, então os outros seguem e o cron falha para tentar de novo", async () => {
    const work = (subscriptionId: string) => ({ kind: "subscription", subscriptionId }) as const;
    await db.insert(stripeEvents).values([
      { eventId: "evt_1", type: "x", work: work("sub_1"), receivedAt: ago(2 * DAY) },
      { eventId: "evt_2", type: "x", work: work("sub_2"), receivedAt: ago(DAY) },
    ]);
    triggerMock.trigger.mockRejectedValueOnce(new Error("trigger down"));
    const before = acceptedJobs.length;

    await expect(recover()).rejects.toThrow("1 of 2");

    expect(acceptedJobs.slice(before)).toMatchObject([{ payload: { eventId: "evt_2" } }]);
    expect(await recover()).toEqual({ enqueued: 2 });
  });
});

describe("disputa ou reembolso concluído com atraso", () => {
  const unix = (date: Date) => Math.floor(date.getTime() / 1000);

  it.each([
    ["disputa", disputeEvent],
    ["reembolso total", () => stripeEvent("charge.refunded", { id: "ch_1", object: "charge", refunded: true })],
  ])("quando o cliente assinou de novo depois (%s), então só a assinatura antiga é cancelada", async (_name, makeEvent) => {
    await createUser({ stripeCustomerId: "cus_1" });
    putSubscription({ id: "sub_old", customer: "cus_1", status: "active", created: unix(ago(30 * DAY)) });
    putCharge({ id: "ch_1", customer: "cus_1", refunded: true });
    const event = makeEvent();
    await failedEvent(event, 5 * 60 * MINUTE);
    putSubscription({ id: "sub_new", customer: "cus_1", status: "active", created: unix(ago(60 * MINUTE)) });

    await withStripeTasks(recover);

    expect(stripeState.subscriptions.get("sub_old")!.status).toBe("canceled");
    expect(stripeState.subscriptions.get("sub_new")!.status).toBe("active");
    expect(await eventRow(event.id)).toMatchObject({ processedAt: expect.any(Date) });
  });
});

describe("purge e eventos pendentes", () => {
  it("quando passa de 90 dias, então apaga o concluído e mantém o pendente que ainda dá para recuperar", async () => {
    const work = { kind: "subscription", subscriptionId: "sub_1" } as const;
    await db.insert(stripeEvents).values([
      { eventId: "evt_pronto", type: "x", work, receivedAt: ago(91 * DAY), processedAt: ago(91 * DAY) },
      { eventId: "evt_pendente", type: "x", work, receivedAt: ago(91 * DAY) },
    ]);
    await runTask(purge, { timestamp: new Date() });
    expect((await db.select().from(stripeEvents)).map((e) => e.eventId)).toEqual(["evt_pendente"]);
  });
});
