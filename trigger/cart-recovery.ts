import { schedules } from "@trigger.dev/sdk";
import { and, eq, gte, inArray, isNull, lte } from "drizzle-orm";
import { db, emailLog, subscriptions, users } from "@/db/client";
import { clerkContacts } from "@/lib/clerk-backend";
import { EmailError, sendEmail } from "@/lib/email/client";
import { cartRecoveryEmail } from "@/lib/email/templates";
import { unsubscribeHeaders, unsubscribeUrl } from "@/lib/email/unsubscribe";
import { CART_MAX_AGE_MS, CART_MIN_AGE_MS, cartKind, dueStep, stepOfKind, type CartStep } from "@/lib/engine/cart-recovery";
import { numberEnv, siteUrl } from "@/lib/env";
import { CHECKOUT_URL } from "@/lib/routes";
import { errorAttrs, log } from "./log";

// Resend's default rate limit is 2 requests/s. A run sends at most MAX_SENDS (~3 min at the default pace, inside
// maxDuration); the rest is picked up by the next hourly run.
const MAX_SENDS = 250;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const subscribeUrl = (step: CartStep) => {
  const url = new URL(`${siteUrl()}${CHECKOUT_URL}`);
  if (step === 3) url.searchParams.set("plan", "annual");
  url.searchParams.set("utm_source", "email");
  url.searchParams.set("utm_medium", "cart_recovery");
  url.searchParams.set("utm_campaign", `step_${step}`);
  return url.toString();
};

/** Still a lead right before sending: row exists, not complimentary, never subscribed, not opted out. */
async function stillLead(userId: string) {
  const user = await db.query.users.findFirst({
    where: eq(users.id, userId),
    columns: { complimentary: true, marketingOptOutAt: true },
    with: { subscription: { columns: { userId: true } } },
  });
  return Boolean(user && !user.complimentary && !user.marketingOptOutAt && !user.subscription);
}

/**
 * Cart recovery: e-mails people who created an account and never subscribed, 1h, 24h and 72h after sign-up
 * (lib/engine/cart-recovery.ts). Anyone with a subscription row, in any status, is churn rather than a lead.
 * Safe to run twice: the (user, step) row in email_log is claimed before sending, and Resend's idempotency key
 * covers a crash between the send and the claim being kept.
 */
export const cartRecovery = schedules.task({
  id: "cart-recovery",
  cron: "10 * * * *",
  machine: "micro",
  maxDuration: 300,
  run: async (payload) => {
    const now = payload.timestamp.getTime();
    const interval = numberEnv("EMAIL_SEND_INTERVAL_MS", 600);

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
    if (leads.length === 0) return { sent: 0, skipped: 0, failed: 0 };

    const sentSteps = new Map<string, number[]>();
    const logged = await db
      .select({ userId: emailLog.userId, kind: emailLog.kind })
      .from(emailLog)
      .where(inArray(emailLog.userId, leads.map((l) => l.id)));
    for (const { userId, kind } of logged) {
      const step = stepOfKind(kind);
      if (step) sentSteps.set(userId, [...(sentSteps.get(userId) ?? []), step]);
    }

    const due = leads
      .map((lead) => ({ ...lead, step: dueStep(now - lead.createdAt.getTime(), sentSteps.get(lead.id) ?? []) }))
      .filter((lead): lead is typeof lead & { step: CartStep } => lead.step !== null)
      .slice(0, MAX_SENDS);
    if (due.length === 0) return { sent: 0, skipped: 0, failed: 0 };

    const contacts = await clerkContacts(due.map((l) => l.clerkId));

    let sent = 0;
    let skipped = 0;
    let failed = 0;
    for (const lead of due) {
      const kind = cartKind(lead.step);
      // Paid (or opted out) since the query ran: skip without claiming, nothing to send later either.
      if (!(await stillLead(lead.id))) {
        skipped++;
        continue;
      }

      const claimed = await db.insert(emailLog).values({ userId: lead.id, kind }).onConflictDoNothing().returning();
      if (claimed.length === 0) continue;

      const contact = contacts.get(lead.clerkId);
      if (!contact?.email) {
        skipped++; // gone from Clerk or no address: keep the claim, there is no one to retry for
        log.info("Cart recovery skipped, no e-mail in Clerk", { user_id: lead.id, step: lead.step });
        continue;
      }

      if (sent + failed > 0 && interval > 0) await sleep(interval);
      try {
        const email = cartRecoveryEmail(lead.step, {
          firstName: contact.firstName,
          subscribeUrl: subscribeUrl(lead.step),
          unsubscribeUrl: unsubscribeUrl(lead.id),
        });
        const resendId = await sendEmail({
          to: contact.email,
          ...email,
          headers: unsubscribeHeaders(lead.id),
          idempotencyKey: `cart-${lead.id}-${lead.step}`,
        });
        await db.update(emailLog).set({ resendId }).where(and(eq(emailLog.userId, lead.id), eq(emailLog.kind, kind)));
        sent++;
      } catch (err) {
        failed++;
        if (err instanceof EmailError && err.isPermanent) {
          log.warn("Cart recovery e-mail refused, not retrying", { user_id: lead.id, step: lead.step, ...errorAttrs(err) });
          continue; // keep the claim
        }
        // Release the claim so the next run retries.
        await db.delete(emailLog).where(and(eq(emailLog.userId, lead.id), eq(emailLog.kind, kind)));
        log.warn("Cart recovery e-mail failed, will retry next run", { user_id: lead.id, step: lead.step, ...errorAttrs(err) });
      }
    }

    if (sent || skipped || failed) {
      log.info("Cart recovery done", { cart_sent: sent, cart_skipped: skipped, cart_failed: failed });
    }
    return { sent, skipped, failed };
  },
});
