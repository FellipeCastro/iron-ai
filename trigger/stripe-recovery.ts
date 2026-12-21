import { schedules } from "@trigger.dev/sdk";
import { enqueueStripeEvent, findUnprocessedStripeEvents } from "@/lib/services/stripe-event-queue";
import { errorAttrs, log } from "./log";

// Past the whole retry schedule of `stripe-event` (about 2 minutes of waits), so a normal run is never picked up.
const MIN_AGE_MS = 15 * 60_000;

/**
 * Hourly: enqueues again the Stripe events received but never finished (retries exhausted, or the enqueue was lost and
 * Stripe gave up). Stripe already got its 200 and will not resend them. Safe to run twice: see enqueueStripeEvent.
 * An event that keeps failing is tried every hour and reported to Sentry each time, until it is fixed.
 */
export const recoverStripeEvents = schedules.task({
  id: "stripe-event-recovery",
  cron: "40 * * * *",
  machine: "micro",
  run: async (payload) => {
    const pending = await findUnprocessedStripeEvents(new Date(payload.timestamp.getTime() - MIN_AGE_MS));
    let failed = 0;
    for (const event of pending) {
      try {
        await enqueueStripeEvent(event);
        log.warn("Stripe event enqueued for recovery", { event_id: event.eventId, event_type: event.type });
      } catch (err) {
        // One bad enqueue must not hold back the others.
        failed++;
        log.error("Stripe event recovery enqueue failed", { event_id: event.eventId, event_type: event.type, ...errorAttrs(err) });
      }
    }
    if (failed > 0) throw new Error(`Could not enqueue ${failed} of ${pending.length} unprocessed Stripe events`);
    return { enqueued: pending.length };
  },
});
