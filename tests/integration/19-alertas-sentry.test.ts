import type { ErrorEvent } from "@sentry/nextjs";
import { describe, expect, it } from "vitest";
import { POST } from "@/app/api/webhooks/stripe/route";
import { scrub } from "@/lib/sentry";
import { createSubscription, createUser } from "./helpers/factories";
import { putCharge, putSubscription, sentryMock, stripeState } from "./helpers/mocks";
import { stripeEvent, stripeWebhookRequest } from "./helpers/requests";
import { withStripeTasks } from "./helpers/tasks";

// O Sentry é simulado, então o `beforeSend` não roda sozinho: aqui cada alerta passa pelo `scrub` real, para conferir
// o que o dono recebe de fato.

const deliver = (event: ReturnType<typeof stripeEvent>) => withStripeTasks(() => POST(stripeWebhookRequest(event)));

const received = (message: string) =>
  sentryMock.captureEvent.mock.calls
    .map(([event]) => scrub(structuredClone(event) as ErrorEvent))
    .filter((event) => event.message === message);

async function payingCustomer() {
  const user = await createUser({ stripeCustomerId: "cus_1" });
  await createSubscription(user.id, { stripeSubscriptionId: "sub_1", status: "active" });
  putSubscription({ id: "sub_1", customer: "cus_1", status: "active", created: 1_700_000_000, latest_invoice: "in_1" });
}

describe("alertas de pagamento chegam ao Sentry com os ids", () => {
  it("quando há disputa, então o alerta diz a disputa, a cobrança e o cliente", async () => {
    await payingCustomer();
    putCharge({ id: "ch_1", customer: "cus_1" });
    const event = stripeEvent("charge.dispute.created", { id: "dp_1", object: "dispute", charge: "ch_1", reason: "fraudulent", amount: 1000 });

    await deliver(event);

    const alerts = received("Stripe dispute opened");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].extra).toEqual({
      event_id: event.id,
      customer_id: "cus_1",
      charge_id: "ch_1",
      dispute_id: "dp_1",
      reason: "fraudulent",
      amount: 1000,
      cancelled: 1,
    });
  });

  it("quando há reembolso total, então o alerta diz a cobrança e o cliente", async () => {
    await payingCustomer();
    putCharge({ id: "ch_1", customer: "cus_1", refunded: true });
    const event = stripeEvent("charge.refunded", { id: "ch_1", object: "charge", refunded: true });

    await deliver(event);

    const alerts = received("Stripe charge fully refunded");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].extra).toEqual({ event_id: event.id, customer_id: "cus_1", charge_id: "ch_1", cancelled: 1 });
  });

  it("quando há aviso de fraude, então o alerta diz o aviso e o tipo", async () => {
    const event = stripeEvent("radar.early_fraud_warning.created", { id: "issfr_1", fraud_type: "card_never_received", actionable: true });

    await deliver(event);

    const alerts = received("Stripe early fraud warning");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].extra).toEqual({ event_id: event.id, warning_id: "issfr_1", fraud_type: "card_never_received", actionable: true });
  });

  it("quando há cobrança dupla, então o alerta diz o cliente, as assinaturas e o valor devolvido", async () => {
    await payingCustomer();
    putSubscription({ id: "sub_2", customer: "cus_1", status: "active", created: 1_700_000_060, latest_invoice: "in_2" });
    stripeState.invoicePayments.set("in_1", ["pi_1"]);
    stripeState.invoicePayments.set("in_2", ["pi_2"]);
    const event = stripeEvent("customer.subscription.created", { id: "sub_2", object: "subscription" });

    await deliver(event);

    const alerts = received("Stripe duplicate subscription cancelled and refunded");
    expect(alerts).toHaveLength(1);
    expect(alerts[0].extra).toEqual({
      event_id: event.id,
      customer_id: "cus_1",
      kept_subscription_id: "sub_1",
      cancelled_subscription_ids: ["sub_2"],
      refunded_amount: expect.any(Number),
    });
  });
});
