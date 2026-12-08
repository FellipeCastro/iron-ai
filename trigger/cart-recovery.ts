import { schedules } from "@trigger.dev/sdk";
import { and, eq, gte, isNull, lte } from "drizzle-orm";
import { db, subscriptions, users } from "@/db/client";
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

/**
 * Still a lead right before sending: row exists, not complimentary, never subscribed, not opted out, and still
 * inside the 30 days by its current age (the schedule timestamp only picks the step).
 */
async function stillLead(userId: string) {
  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { complimentary: true, marketingOptOutAt: true, createdAt: true },
    with: { subscription: { columns: { userId: true } } },
  });
  return Boolean(
    user && !user.complimentary && !user.marketingOptOutAt && !user.subscription && Date.now() - user.createdAt.getTime() <= CART_MAX_AGE_MS,
  );
}

const cartSequence: EmailSequence<SequenceCandidate> = {
  name: "cart",
  marketing: true,
  candidates: async (now) => {
    const leads = await db
      .select({ id: users.id, clerkId: users.clerkId, createdAt: users.createdAt })
      .from(users)
      .leftJoin(subscriptions, eq(subscriptions.userId, users.id))
      .where(
        and(
          eq(users.complimentary, false),
          isNull(users.marketingOptOutAt),
          isNull(subscriptions.userId),
          gte(users.createdAt, new Date(now - CART_MAX_AGE_MS)),
          lte(users.createdAt, new Date(now - CART_MIN_AGE_MS)),
        ),
      );
    return leads.map((l) => ({ userId: l.id, clerkId: l.clerkId, ref: "", since: l.createdAt.getTime() }));
  },
  stillDue: (c) => stillLead(c.userId),
  build: async (c, step, contact, unsubscribe) =>
    cartRecoveryEmail(step as CartStep, { firstName: contact.firstName, subscribeUrl: subscribeUrl(step as CartStep), unsubscribeUrl: unsubscribe! }),
};

/**
 * Cart recovery: e-mails people who created an account and never subscribed, 1h, 24h and 72h after sign-up
 * (lib/engine/email-sequences.ts). Anyone with a subscription row, in any status, is churn rather than a lead.
 * Claiming, retries and idempotency are in ./email-sequence.ts.
 */
export const cartRecovery = schedules.task({
  id: "cart-recovery",
  cron: "10 * * * *",
  machine: "micro",
  maxDuration: 300,
  run: async (payload) => runSequence(cartSequence, payload.timestamp.getTime(), MAX_SENDS),
});
