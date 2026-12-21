import { idempotencyKeys, tasks } from "@trigger.dev/sdk";
import { and, asc, isNotNull, isNull, lt } from "drizzle-orm";
import { db, stripeEvents, type StripeEventWork } from "@/db/client";
import { enqueue } from "@/lib/trace";
import type { processStripeEvent, StripeEventPayload } from "@/trigger/stripe-events";

// Used by the webhook and by the recovery cron (worker), so no `server-only` imports here.

/**
 * Enqueues the run that processes a Stripe event. Safe to repeat: the key is the event's, so a trigger while a run is in
 * flight (or after it succeeded) reuses that run. Trigger.dev clears the key only when a run fails for good, and that is
 * what lets the recovery cron start a new one.
 */
export function enqueueStripeEvent({ eventId, type, work }: StripeEventPayload) {
  return enqueue("stripe-event", async ({ metadata }) =>
    tasks.trigger<typeof processStripeEvent>(
      "stripe-event",
      { eventId, type, work },
      {
        idempotencyKey: await idempotencyKeys.create(`stripe-${eventId}`, { scope: "global" }),
        concurrencyKey: concurrencyKeyOf(work),
        tags: [`stripe_${type}`],
        metadata,
      },
    ),
  );
}

/** Events received before `cutoff` and still not processed. Rows saved before `work` existed cannot be rebuilt. */
export async function findUnprocessedStripeEvents(cutoff: Date): Promise<StripeEventPayload[]> {
  const rows = await db
    .select({ eventId: stripeEvents.eventId, type: stripeEvents.type, work: stripeEvents.work })
    .from(stripeEvents)
    .where(and(isNull(stripeEvents.processedAt), isNotNull(stripeEvents.work), lt(stripeEvents.receivedAt, cutoff)))
    .orderBy(asc(stripeEvents.receivedAt));
  return rows.flatMap(({ work, ...row }) => (work ? [{ ...row, work }] : []));
}

function concurrencyKeyOf(work: StripeEventWork) {
  switch (work.kind) {
    case "subscription":
      return work.subscriptionId;
    case "dispute":
    case "refund":
      return work.chargeId;
    case "fraud_warning":
      return work.warningId;
  }
}
