import { schedules } from "@trigger.dev/sdk";
import { and, eq, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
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

// A pending claim is abandoned once no run can still be working on it (runs stop at maxDuration, 5 min).
const STALE_CLAIM_MS = 15 * 60_000;
// Resend keeps an idempotency key for 24h. A pending claim is resent (same key) only inside that window, with a
// margin: within it a send that did go out is answered with the original e-mail, past it it could go out twice.
const RETRY_WINDOW_MS = 23 * 3_600_000;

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

const logRow = (userId: string, kind: ReturnType<typeof cartKind>) => and(eq(emailLog.userId, userId), eq(emailLog.kind, kind));

/**
 * Cart recovery: e-mails people who created an account and never subscribed, 1h, 24h and 72h after sign-up
 * (lib/engine/cart-recovery.ts). Anyone with a subscription row, in any status, is churn rather than a lead.
 * Safe to run twice: the (user, step) row in email_log is claimed before sending. A claim left pending (crash,
 * transient Resend error, save failure after the send) is taken over by a later run and resent with the same
 * Resend idempotency key while that key is still valid; past that it is closed without sending.
 */
export const cartRecovery = schedules.task({
  id: "cart-recovery",
  cron: "10 * * * *",
  machine: "micro",
  maxDuration: 300,
  run: async (payload) => {
    const now = payload.timestamp.getTime();
    const interval = numberEnv("EMAIL_SEND_INTERVAL_MS", 600);
    // Real clock, not the schedule timestamp: a replayed old run must not resend a key Resend no longer holds.
    const windowStart = new Date(Date.now() - RETRY_WINDOW_MS);
    const staleBefore = new Date(now - STALE_CLAIM_MS);

    // Unknown outcome past the idempotency window: a resend could duplicate it, so it stays unsent.
    const expired = await db
      .update(emailLog)
      .set({ status: "skipped" })
      .where(and(eq(emailLog.status, "pending"), lt(emailLog.sentAt, windowStart)))
      .returning({ userId: emailLog.userId, kind: emailLog.kind });
    for (const row of expired) log.warn("Cart recovery claim expired unconfirmed, not resending", { user_id: row.userId, kind: row.kind });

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
    const retries = new Map<string, CartStep>();
    const logged = await db
      .select({ userId: emailLog.userId, kind: emailLog.kind, status: emailLog.status, attemptedAt: emailLog.attemptedAt })
      .from(emailLog)
      .where(inArray(emailLog.userId, leads.map((l) => l.id)));
    for (const { userId, kind, status, attemptedAt } of logged) {
      const step = stepOfKind(kind);
      if (!step) continue;
      // Pending counts as sent for the sequence: a later step is never sent alongside an unconfirmed one.
      sentSteps.set(userId, [...(sentSteps.get(userId) ?? []), step]);
      if (status === "pending" && attemptedAt < staleBefore) retries.set(userId, step);
    }

    const due = leads
      .map((lead) => {
        const retry = retries.get(lead.id);
        if (retry) return { ...lead, step: retry, retry: true };
        return { ...lead, step: dueStep(now - lead.createdAt.getTime(), sentSteps.get(lead.id) ?? []), retry: false };
      })
      .filter((lead): lead is typeof lead & { step: CartStep } => lead.step !== null)
      .slice(0, MAX_SENDS);
    if (due.length === 0) return { sent: 0, skipped: 0, failed: 0 };

    const contacts = await clerkContacts(due.map((l) => l.clerkId));

    let sent = 0;
    let skipped = 0;
    let failed = 0;
    for (const lead of due) {
      const kind = cartKind(lead.step);
      // Pause before the final check, so an unsubscribe made during the pause still stops this send.
      if (sent + failed > 0 && interval > 0) await sleep(interval);
      // Paid (or opted out) since the query ran: skip without claiming, nothing to send later either.
      if (!(await stillLead(lead.id))) {
        skipped++;
        continue;
      }

      const claimed = lead.retry
        ? await db
            .update(emailLog)
            .set({ attemptedAt: sql`now()` })
            .where(
              and(logRow(lead.id, kind), eq(emailLog.status, "pending"), lt(emailLog.attemptedAt, staleBefore), gte(emailLog.sentAt, windowStart)),
            )
            .returning()
        : await db.insert(emailLog).values({ userId: lead.id, kind }).onConflictDoNothing().returning();
      if (claimed.length === 0) continue;

      const contact = contacts.get(lead.clerkId);
      if (!contact?.email) {
        skipped++; // gone from Clerk or no address: close the claim, there is no one to retry for
        await db.update(emailLog).set({ status: "skipped" }).where(logRow(lead.id, kind));
        log.info("Cart recovery skipped, no e-mail in Clerk", { user_id: lead.id, step: lead.step });
        continue;
      }

      let resendId: string;
      try {
        const email = cartRecoveryEmail(lead.step, {
          firstName: contact.firstName,
          subscribeUrl: subscribeUrl(lead.step),
          unsubscribeUrl: unsubscribeUrl(lead.id),
        });
        resendId = await sendEmail({
          to: contact.email,
          ...email,
          headers: unsubscribeHeaders(lead.id),
          idempotencyKey: `cart-${lead.id}-${lead.step}`,
        });
      } catch (err) {
        failed++;
        if (err instanceof EmailError && err.isPermanent) {
          await db.update(emailLog).set({ status: "skipped" }).where(logRow(lead.id, kind));
          log.warn("Cart recovery e-mail refused, not retrying", { user_id: lead.id, step: lead.step, ...errorAttrs(err) });
          continue;
        }
        // Outcome unknown (Resend may have taken it): the claim stays pending and a later run resends with the same key.
        log.warn("Cart recovery e-mail failed, will retry next run", { user_id: lead.id, step: lead.step, ...errorAttrs(err) });
        continue;
      }

      // Resend accepted it: counted as sent even if saving that fails. The claim then stays pending, and the retry
      // (same idempotency key) gets this same e-mail back from Resend instead of sending another.
      sent++;
      try {
        await db.update(emailLog).set({ status: "sent", resendId }).where(logRow(lead.id, kind));
      } catch (err) {
        log.error("Cart recovery e-mail sent but not saved, a later run reconciles it", { user_id: lead.id, step: lead.step, ...errorAttrs(err) });
      }
    }

    if (sent || skipped || failed || expired.length) {
      log.info("Cart recovery done", { cart_sent: sent, cart_skipped: skipped, cart_failed: failed, cart_expired: expired.length });
    }
    return { sent, skipped, failed };
  },
});
