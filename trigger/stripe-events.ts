import { createHash } from "node:crypto";
import * as Sentry from "@sentry/node";
import { concurrencyLimit, task } from "@trigger.dev/sdk";
import { and, eq, isNull } from "drizzle-orm";
import { db, stripeEvents, type StripeEventWork } from "@/db/client";
import { ACCESS_STATUSES } from "@/lib/services/access";
import { stripe } from "@/lib/stripe-client";
import {
  cancelCustomerSubscriptions,
  cancelDuplicateSubscriptions,
  completedDuplicateCleanups,
  refundedForDuplicate,
  syncSubscription,
} from "@/lib/subscription-sync";
import { log } from "./log";

/**
 * The event body only says WHICH object changed (`work`): the task reads that object's current state back from Stripe,
 * so retries and out-of-order deliveries cannot apply a stale snapshot.
 */
export type StripeEventPayload = { eventId: string; type: string; work: StripeEventWork };

// Events about the same subscription or charge run one at a time (concurrencyKey set by the webhook).
export const stripeEventSync = concurrencyLimit({ name: "stripe-event", perKey: 1 });

export const processStripeEvent = task({
  id: "stripe-event",
  concurrency: stripeEventSync,
  // Stripe got its 200 when the event was enqueued and will not redeliver it, so retry harder than the default.
  retry: { maxAttempts: 8, factor: 2, minTimeoutInMs: 1000, maxTimeoutInMs: 60_000, randomize: true },
  run: async ({ eventId, type, work }: StripeEventPayload) => {
    // The run is already unique per event (idempotency key); this also covers a replay after that key expired.
    const claim = await db.query.stripeEvents.findFirst({ where: eq(stripeEvents.eventId, eventId), columns: { processedAt: true, receivedAt: true } });
    if (claim?.processedAt) {
      log.info("Stripe event already processed", { event_id: eventId, event_type: type });
      return { skipped: true };
    }

    await apply(eventId, type, work, cutoffOf(work, claim?.receivedAt));

    await db.update(stripeEvents).set({ processedAt: new Date() }).where(eq(stripeEvents.eventId, eventId));
    return { skipped: false };
  },
  onFailure: async ({ payload }) => {
    // Retries exhausted: Stripe will not send this event again, so trigger/stripe-recovery.ts enqueues it every hour.
    log.error("Stripe event failed for good", { event_id: payload.eventId, event_type: payload.type });
  },
});

/**
 * A dispute or refund only cancels the subscriptions that existed when it happened, however late it is delivered or
 * finished (trigger/stripe-recovery.ts): one bought after it stays. Stripe's own time decides, the same clock as the
 * subscriptions'. Rows saved without it use the time the webhook received the event.
 */
function cutoffOf(work: StripeEventWork, receivedAt?: Date) {
  return "occurredAt" in work && work.occurredAt ? new Date(work.occurredAt * 1000) : receivedAt;
}

async function apply(eventId: string, type: string, work: StripeEventWork, existingAt?: Date) {
  switch (work.kind) {
    case "subscription": {
      const customer = await syncSubscription(work.subscriptionId);
      if (!customer) {
        // Someone may be paying without an account (it was deleted while the Checkout was open): only a person can
        // decide the refund. Subscriptions that already ended are the normal echo of an account deletion.
        const sub = await stripe().subscriptions.retrieve(work.subscriptionId);
        if (ACCESS_STATUSES.includes(sub.status)) {
          const owner = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
          await alert("Stripe subscription without an account", eventId, type, { customer_id: owner, subscription_id: sub.id });
        }
        return;
      }
      // Two live subscriptions = the user is billed twice: cancel and refund the newer one, and tell the owner.
      await cancelDuplicateSubscriptions(customer, eventId);
      // The alert is built from the saved cleanups this event owns, not from what this attempt cancelled: a retry
      // after the cleanup finished but before Sentry acknowledged still sends it (alert() skips it once alertedAt is set).
      const cleanups = await completedDuplicateCleanups(eventId);
      if (cleanups.length > 0) {
        await alert("Stripe duplicate subscription cancelled and refunded", eventId, type, {
          customer_id: customer,
          kept_subscription_id: cleanups[0].keptSubscriptionId,
          cancelled_subscription_ids: cleanups.map((c) => c.subscriptionId),
          refunded_amount: cleanups.reduce((sum, c) => sum + (c.refundedAmount ?? 0), 0),
        });
      }
      return;
    }
    case "dispute": {
      const charge = await stripe().charges.retrieve(work.chargeId);
      const customer = customerOf(charge);
      const cancelled = await cancelAfterRisk(customer, eventId, existingAt);
      await alert("Stripe dispute opened", eventId, type, {
        customer_id: customer,
        charge_id: work.chargeId,
        dispute_id: work.disputeId,
        reason: work.reason,
        amount: work.amount,
        cancelled,
      });
      return;
    }
    case "refund": {
      // Only the event that completed the refund carries refunded=true in its body; earlier partial-refund events
      // do not. Without this, a stale or reordered event for the same charge would cancel a replacement subscription.
      if (!work.fullAtEvent) return;
      // The body is a snapshot from when it was sent; also confirm with Stripe that the charge is fully refunded now.
      const charge = await stripe().charges.retrieve(work.chargeId);
      if (!charge.refunded) return;
      // Our own refund of a duplicate subscription (already cancelled), even if the charge also had earlier partial
      // refunds: cancelling everything would also end the subscription the user kept.
      if (await refundedForDuplicate(charge.id)) return;
      const customer = customerOf(charge);
      const cancelled = await cancelAfterRisk(customer, eventId, existingAt);
      await alert("Stripe charge fully refunded", eventId, type, { customer_id: customer, charge_id: charge.id, cancelled });
      return;
    }
    case "fraud_warning":
      // Not actionable by code: refunding before it becomes a dispute is a business call, so just alert.
      await alert("Stripe early fraud warning", eventId, type, { warning_id: work.warningId, fraud_type: work.fraudType, actionable: work.actionable });
      return;
  }
}

function customerOf(charge: { customer: string | { id: string } | null }) {
  return typeof charge.customer === "string" ? charge.customer : charge.customer?.id;
}

async function cancelAfterRisk(customer: string | undefined, eventId: string, existingAt?: Date) {
  return customer ? cancelCustomerSubscriptions(customer, eventId, existingAt) : 0;
}

/**
 * Ids only, no personal data: `scrub` (lib/sentry.ts) drops any `extra` field missing from its list, so a new field
 * must be added there too. A warning-level message is what makes Sentry notify the owner.
 * The run is retried until `processedAt` is saved, so `alertedAt` is set only after Sentry acknowledged the event
 * (flush). Every attempt sends under the same event id derived from the Stripe event id, which Sentry deduplicates: a
 * retry after the acknowledgment but before `alertedAt` is saved does not notify the owner twice.
 */
async function alert(message: string, eventId: string, type: string, extra: Record<string, unknown>) {
  const delivered = await db.query.stripeEvents.findFirst({ where: eq(stripeEvents.eventId, eventId), columns: { alertedAt: true } });
  if (delivered?.alertedAt) return;
  Sentry.captureEvent({
    event_id: createHash("sha256").update(`stripe-alert:${eventId}`).digest("hex").slice(0, 32),
    message,
    level: "warning",
    tags: { stripe_event: type },
    extra: { event_id: eventId, ...extra },
  });
  // A false flush means the event may not have left the process: throw so the run retries instead of marking it sent.
  if (!(await Sentry.flush(5000))) throw new Error(`Sentry did not acknowledge the alert for Stripe event ${eventId}`);
  await db
    .update(stripeEvents)
    .set({ alertedAt: new Date() })
    .where(and(eq(stripeEvents.eventId, eventId), isNull(stripeEvents.alertedAt)));
}
