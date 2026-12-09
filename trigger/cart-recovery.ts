import { schedules } from "@trigger.dev/sdk";
import { and, eq, gte, isNull, lte, or, type SQL, sql } from "drizzle-orm";
import { db, emailLog, subscriptions, users } from "@/db/client";
import { cartRecoveryEmail } from "@/lib/email/templates";
import { CART_MAX_AGE_MS, CART_MIN_AGE_MS, type CartStep } from "@/lib/engine/cart-recovery";
import { siteUrl } from "@/lib/env";
import { CHECKOUT_URL } from "@/lib/routes";
import { type EmailSequence, runSequence, type SequenceCandidate } from "./email-sequence";

// A run sends at most MAX_SENDS (~3 min at the default pace, inside maxDuration); the rest is picked up by the next run.
const MAX_SENDS = 250;

const subscribeUrl = (step: CartStep) => {
  const url = new URL(`${siteUrl()}${CHECKOUT_URL}`);
  if (step === 3) url.searchParams.set("plan", "annual");
  url.searchParams.set("utm_source", "email");
  url.searchParams.set("utm_medium", "cart_recovery");
  url.searchParams.set("utm_campaign", `step_${step}`);
  return url.toString();
};

/** When step 1 was claimed, if it was. */
const firstClaim = () =>
  sql<Date | null>`(select ${emailLog.sentAt} from ${emailLog} where ${emailLog.userId} = ${users.id} and ${emailLog.kind} = 'cart_1')`.mapWith(emailLog.sentAt);

/**
 * Leads (not complimentary, never subscribed, not opted out) in the sequence at `now`. The clock starts at step 1:
 * a lead nobody reached yet is due step 1 now (an old lead, or one the e-mails failed for, still gets the whole
 * sequence instead of only the last step), and steps 2 and 3 count from step 1's claim. A lead may enter while its
 * account is under 30 days old, and stays until 30 days after step 1.
 */
async function leads(now: number, where?: SQL): Promise<SequenceCandidate[]> {
  const rows = await db
    .select({ id: users.id, clerkId: users.clerkId, createdAt: users.createdAt, firstClaim: firstClaim() })
    .from(users)
    .leftJoin(subscriptions, eq(subscriptions.userId, users.id))
    .where(
      and(
        eq(users.complimentary, false),
        isNull(users.marketingOptOutAt),
        isNull(subscriptions.userId),
        lte(users.createdAt, new Date(now - CART_MIN_AGE_MS)),
        or(gte(users.createdAt, new Date(now - CART_MAX_AGE_MS)), sql`${firstClaim()} >= ${new Date(now - CART_MAX_AGE_MS).toISOString()}::timestamptz`),
        where,
      ),
    );
  return rows.map((r) => ({
    userId: r.id,
    clerkId: r.clerkId,
    ref: "",
    // Without step 1, a later step already sent (old leads under the former rule) still blocks it in dueSequenceStep.
    since: r.firstClaim ? r.firstClaim.getTime() - CART_MIN_AGE_MS : Math.max(r.createdAt.getTime(), now - CART_MIN_AGE_MS),
  }));
}

const cartSequence: EmailSequence<SequenceCandidate> = {
  name: "cart",
  marketing: true,
  candidates: (now) => leads(now),
  // Still a lead right before sending, by the real clock (a replayed old run only picks the step).
  stillDue: async (c) => (await leads(Date.now(), eq(users.id, c.userId))).length > 0,
  build: async (c, step, contact, unsubscribe) =>
    cartRecoveryEmail(step as CartStep, { firstName: contact.firstName, subscribeUrl: subscribeUrl(step as CartStep), unsubscribeUrl: unsubscribe! }),
};

/**
 * Cart recovery: e-mails people who created an account and never subscribed, three times: 1h after sign-up (or at
 * once, for a lead older than that never reached), then 23h and 71h after that first e-mail (lib/engine/email-sequences.ts).
 * Anyone with a subscription row, in any status, is churn rather than a lead. Claiming, retries and idempotency are in
 * ./email-sequence.ts.
 */
export const cartRecovery = schedules.task({
  id: "cart-recovery",
  cron: "10 * * * *",
  machine: "micro",
  maxDuration: 300,
  run: async (payload) => runSequence(cartSequence, payload.timestamp.getTime(), MAX_SENDS),
});
