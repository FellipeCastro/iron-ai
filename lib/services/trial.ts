import { eq } from "drizzle-orm";
import { db, subscriptions } from "@/db/client";
import { TRIAL_DAYS } from "@/lib/pricing";
import { stripe } from "@/lib/stripe-client";

// The free trial: who gets one and how Checkout asks Stripe for it. One trial per account: only an account that never
// had any subscription. The decision is always made here, on the server; the browser only sends the plan.

/** Local view of the rule, for the pages (which offer the trial or not): no subscription row was ever saved. */
export async function hasNoSubscriptionRow(userId: string) {
  const row = await db.query.subscriptions.findFirst({ where: eq(subscriptions.userId, userId), columns: { userId: true } });
  return !row;
}

/** Stripe knows no subscription of this customer, in any status: one is enough to rule the trial out. */
export async function noStripeSubscription(customerId: string) {
  const { data } = await stripe().subscriptions.list({ customer: customerId, status: "all", limit: 1 });
  return data.length === 0;
}

/**
 * The full rule, used by Checkout under the user's checkout lease: no local row and no subscription of the customer in
 * Stripe, in any status (`stripeSubscriptions` must come from a `status: "all"` list). Stripe is the source of truth: it
 * still knows a subscription whose local row was replaced or never written.
 */
export async function trialEligible(userId: string, stripeSubscriptions: readonly unknown[]) {
  return stripeSubscriptions.length === 0 && (await hasNoSubscriptionRow(userId));
}

/** Checkout Session metadata value: tells an open Session with a trial from one without, so it is reused only if it matches. */
export const trialMetadata = (eligible: boolean) => (eligible ? String(TRIAL_DAYS) : "0");

/**
 * Checkout parameters for the trial. The card is always collected, even with nothing to pay today, so Stripe can
 * charge the plan when the trial ends. A trial that somehow ends without a card is cancelled instead of left unpaid.
 */
export function trialCheckoutParams(eligible: boolean) {
  return {
    payment_method_collection: "always" as const,
    ...(eligible
      ? {
          subscription_data: {
            trial_period_days: TRIAL_DAYS,
            trial_settings: { end_behavior: { missing_payment_method: "cancel" as const } },
          },
        }
      : {}),
  };
}
