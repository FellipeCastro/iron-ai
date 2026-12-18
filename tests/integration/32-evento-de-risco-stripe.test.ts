import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/webhooks/stripe/route";
import { db, stripeEvents, subscriptions } from "@/db";
import { processStripeEvent, type StripeEventPayload } from "@/trigger/stripe-events";
import { createSubscription, createUser } from "./helpers/factories";
import { putCharge, putSubscription, sentryMock, stripeMock, stripeState } from "./helpers/mocks";
import { stripeEvent, stripeWebhookRequest } from "./helpers/requests";
import { runTask, stripeTaskCalls, withStripeTasks } from "./helpers/tasks";

// Disputa e reembolso total cancelam as assinaturas que existiam quando o evento aconteceu no Stripe: nem mais, nem menos.

const MINUTE = 60;
const now = () => Math.floor(Date.now() / 1000);
const dispute = () => stripeEvent("charge.dispute.created", { id: "dp_1", object: "dispute", charge: "ch_1", reason: "fraudulent", amount: 1000 });
const refund = () => stripeEvent("charge.refunded", { id: "ch_1", object: "charge", refunded: true });
const deliver = (event: ReturnType<typeof stripeEvent>) => POST(stripeWebhookRequest(event));
const status = (id: string) => stripeState.subscriptions.get(id)!.status;

async function customer() {
  const user = await createUser({ stripeCustomerId: "cus_1" });
  putCharge({ id: "ch_1", customer: "cus_1", refunded: true });
  return user;
}

describe.each([
  ["disputa", dispute],
  ["reembolso total", refund],
])("assinatura nova depois do evento (%s)", (_name, makeEvent) => {
  it("quando a primeira entrega atrasa, então vale a hora do evento no Stripe, não a da chegada", async () => {
    await customer();
    putSubscription({ id: "sub_old", customer: "cus_1", status: "active", created: now() - 600 * MINUTE });
    putSubscription({ id: "sub_new", customer: "cus_1", status: "active", created: now() - 30 * MINUTE });

    await withStripeTasks(() => deliver({ ...makeEvent(), created: now() - 60 * MINUTE }));

    expect([status("sub_old"), status("sub_new")]).toEqual(["canceled", "active"]);
  });

  it("quando o evento foi salvo sem a hora do Stripe, então vale a da chegada, sem margem", async () => {
    await customer();
    putSubscription({ id: "sub_old", customer: "cus_1", status: "active", created: now() - 600 * MINUTE });
    putSubscription({ id: "sub_new", customer: "cus_1", status: "active", created: now() - 55 * MINUTE });
    const event = makeEvent();
    await deliver(event);
    await db.update(stripeEvents).set({ receivedAt: new Date(Date.now() - 60 * MINUTE * 1000) }).where(eq(stripeEvents.eventId, event.id));

    await runTask(processStripeEvent, stripeTaskCalls()[0][1] as StripeEventPayload);

    expect([status("sub_old"), status("sub_new")]).toEqual(["canceled", "active"]);
  });
});

describe("cancelamento interrompido no meio", () => {
  it("quando a task falha depois de cancelar, então a nova tentativa sincroniza o acesso e o alerta conta todas", async () => {
    const user = await customer();
    await createSubscription(user.id, { stripeSubscriptionId: "sub_1", status: "active" });
    putSubscription({ id: "sub_1", customer: "cus_1", status: "active", created: now() - 20 * MINUTE });
    putSubscription({ id: "sub_2", customer: "cus_1", status: "active", created: now() - 30 * MINUTE });
    const event = { ...dispute(), created: now() };
    stripeState.fail.set("subscriptions.retrieve", new Error("stripe down"));
    await expect(withStripeTasks(() => deliver(event))).rejects.toThrow("stripe down");
    expect(status("sub_1")).toBe("canceled");
    stripeState.fail.clear();
    const payload = stripeTaskCalls()[0][1] as StripeEventPayload;

    await runTask(processStripeEvent, payload);
    await runTask(processStripeEvent, payload);

    expect([status("sub_1"), status("sub_2")]).toEqual(["canceled", "canceled"]);
    expect(await db.select().from(subscriptions)).toMatchObject([{ stripeSubscriptionId: "sub_1", status: "canceled" }]);
    expect(sentryMock.captureEvent.mock.calls.map(([e]) => e.extra.cancelled)).toEqual([2]);
    const keys = stripeMock.subscriptions.cancel.mock.calls.map(([, , options]) => (options as { idempotencyKey: string }).idempotencyKey);
    expect(new Set(keys)).toEqual(new Set([`risk-cancel-${event.id}-sub_1`, `risk-cancel-${event.id}-sub_2`]));
  });
});
