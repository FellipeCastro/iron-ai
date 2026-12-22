import { schedules } from "@trigger.dev/sdk";
import { and, eq, gt, inArray, isNotNull, isNull, or, type SQL, sql } from "drizzle-orm";
import { db, sessions, subscriptions, telegramLinks, users } from "@/db/client";
import { activationEmail, inactivityEmail, paymentFailedEmail } from "@/lib/email/templates";
import { SEQUENCES } from "@/lib/engine/email-sequences";
import { siteUrl } from "@/lib/env";
import { DASHBOARD_URL, SETTINGS_URL } from "@/lib/routes";
import { firstChargeFailed, PAST_DUE_GRACE_MS } from "@/lib/services/access";
import { loadRoutine } from "@/lib/services/routine";
import { nextRoutineDay } from "@/lib/services/workout";
import { stripe } from "@/lib/stripe-client";
import { type EmailSequence, runSequence, type SequenceCandidate } from "./email-sequence";
import { errorAttrs, log } from "./log";

// Shared by the three sequences of one run (~3 min at the default pace, inside maxDuration).
const MAX_SENDS = 250;
const DAY = 86_400_000;

/** Paid and in good standing. past_due is left out: those users get the payment e-mails instead. */
const PAID_STATUSES = ["trialing", "active"];

/** Paid and the period not over yet (same rule as hasAccess: a missed webhook can leave a lapsed row "active"). */
const paidNow = () => and(inArray(subscriptions.status, PAID_STATUSES), gt(subscriptions.currentPeriodEnd, sql`now()`));

const tracked = (path: string, campaign: string, step: number) => {
  const url = new URL(path.startsWith("http") ? path : `${siteUrl()}${path}`);
  url.searchParams.set("utm_source", "email");
  url.searchParams.set("utm_medium", campaign);
  url.searchParams.set("utm_campaign", `step_${step}`);
  return url.toString();
};

// ---------- Activation: subscribed, Telegram never linked ----------

async function activationCandidates(where?: SQL) {
  const rows = await db
    .select({ id: users.id, clerkId: users.clerkId, startedAt: subscriptions.startedAt })
    .from(users)
    .innerJoin(subscriptions, eq(subscriptions.userId, users.id))
    .leftJoin(telegramLinks, eq(telegramLinks.userId, users.id))
    // Rows synced before started_at existed wait for the next Stripe event to fill it in. The period start is no
    // stand-in: a renewal of an old subscription would look like a new one.
    .where(and(paidNow(), isNotNull(subscriptions.startedAt), isNull(telegramLinks.userId), where));
  return rows.map((r) => ({ userId: r.id, clerkId: r.clerkId, ref: "", since: r.startedAt!.getTime() }));
}

const activation: EmailSequence<SequenceCandidate> = {
  name: "activation",
  marketing: false,
  candidates: () => activationCandidates(),
  stillDue: async (c) => (await activationCandidates(eq(users.id, c.userId))).length > 0,
  build: async (_c, step, contact) => activationEmail(step, { firstName: contact.firstName, dashboardUrl: tracked(DASHBOARD_URL, "activation", step) }),
};

// ---------- Inactivity: paid (or complimentary) and linked, no workout for a while ----------

type InactiveCandidate = SequenceCandidate & { lastSession: Date | null };

const lastSession = () => sql<Date | null>`(select max(${sessions.startedAt}) from ${sessions} where ${sessions.userId} = ${users.id})`;

async function inactiveCandidates(where?: SQL): Promise<InactiveCandidate[]> {
  const rows = await db
    .select({ id: users.id, clerkId: users.clerkId, linkedAt: telegramLinks.linkedAt, lastSession: lastSession().mapWith(sessions.startedAt) })
    .from(users)
    .innerJoin(telegramLinks, eq(telegramLinks.userId, users.id))
    .leftJoin(subscriptions, eq(subscriptions.userId, users.id))
    .where(and(or(eq(users.complimentary, true), paidNow()), isNull(users.marketingOptOutAt), where));
  return rows.map((r) => {
    // The clock starts at the last workout, or at linking when there was none since (a relink also restarts it).
    const last = r.lastSession && r.lastSession > r.linkedAt ? r.lastSession : r.linkedAt;
    // The episode is "inactive since <last activity>": training again ends it, the next pause starts a new one.
    return { userId: r.id, clerkId: r.clerkId, ref: last.toISOString(), since: last.getTime(), lastSession: r.lastSession };
  });
}

/** Last activity between the given bounds (ms), in SQL: the same clock as inactiveCandidates. */
const lastActivityBetween = (from: number, to: number) =>
  sql`greatest(${telegramLinks.linkedAt}, ${lastSession()}) between ${new Date(from).toISOString()}::timestamptz and ${new Date(to).toISOString()}::timestamptz`;

const inactive: EmailSequence<InactiveCandidate> = {
  name: "inactive",
  marketing: true,
  candidates: (now) => {
    const { delays, maxAgeMs } = SEQUENCES.inactive;
    return inactiveCandidates(lastActivityBetween(now - maxAgeMs, now - delays[0]));
  },
  // Same episode still on: still paid, linked and opted in, and no workout since (the last activity did not move).
  stillDue: async (c) => (await inactiveCandidates(eq(users.id, c.userId))).some((r) => r.ref === c.ref),
  build: async (c, step, contact, unsubscribe) => {
    const day = await nextRoutineDay(c.userId, await loadRoutine(c.userId));
    const bot = process.env.TELEGRAM_BOT_USERNAME?.replace(/^@/, "");
    return inactivityEmail(step, {
      firstName: contact.firstName,
      daysSince: c.lastSession ? Math.floor((Date.now() - c.lastSession.getTime()) / DAY) : null,
      nextDay: day ? (day.title ? `Treino ${day.letter} (${day.title})` : `Treino ${day.letter}`) : null,
      chatUrl: bot ? `https://t.me/${bot}` : tracked(DASHBOARD_URL, "inactivity", step),
      unsubscribeUrl: unsubscribe!,
    });
  },
};

// ---------- Failed payment: renewal refused, subscription past_due ----------

/** `firstCharge`: the charge at the end of the free trial failed, so the access is already suspended (no grace). */
type PaymentCandidate = SequenceCandidate & { subscriptionId: string; firstCharge: boolean };

async function paymentCandidates(where?: SQL): Promise<PaymentCandidate[]> {
  const rows = await db
    .select({
      id: users.id,
      clerkId: users.clerkId,
      subscriptionId: subscriptions.stripeSubscriptionId,
      periodStart: subscriptions.currentPeriodStart,
      trialEnd: subscriptions.trialEnd,
    })
    .from(users)
    .innerJoin(subscriptions, eq(subscriptions.userId, users.id))
    // Only inside the past_due grace (hasAccess): past it, "your access ends soon" is no longer true. Checked again by
    // stillDue, so a retried claim is not sent after the grace either. A failed first charge after the trial has no
    // grace (access is already off) but gets the same window, with its own copy (firstCharge).
    .where(
      and(
        eq(subscriptions.status, "past_due"),
        gt(subscriptions.currentPeriodStart, sql`now() - ${PAST_DUE_GRACE_MS / 1000}::double precision * interval '1 second'`),
        where,
      ),
    );
  // The episode is the unpaid period: a later failed renewal is a new one. Rows without the period start are skipped
  // until the next Stripe event fills it in.
  return rows.flatMap((r) =>
    r.periodStart
      ? [
          {
            userId: r.id,
            clerkId: r.clerkId,
            ref: r.periodStart.toISOString(),
            since: r.periodStart.getTime(),
            subscriptionId: r.subscriptionId,
            firstCharge: firstChargeFailed({ status: "past_due", currentPeriodStart: r.periodStart, trialEnd: r.trialEnd, currentPeriodEnd: r.periodStart }),
          },
        ]
      : [],
  );
}

/** The open invoice's hosted page (paying it reactivates the subscription); otherwise the settings page (Customer Portal). */
async function payUrl(c: PaymentCandidate, step: number) {
  const fallback = tracked(SETTINGS_URL, "payment_failed", step);
  try {
    const { latest_invoice: latest } = await stripe().subscriptions.retrieve(c.subscriptionId);
    const invoiceId = typeof latest === "string" ? latest : latest?.id;
    if (!invoiceId) return fallback;
    const invoice = await stripe().invoices.retrieve(invoiceId);
    return invoice.status === "open" && invoice.hosted_invoice_url ? invoice.hosted_invoice_url : fallback;
  } catch (err) {
    log.warn("Open invoice lookup failed, linking to settings", { user_id: c.userId, ...errorAttrs(err) });
    return fallback;
  }
}

const payment: EmailSequence<PaymentCandidate> = {
  name: "payment",
  marketing: false,
  candidates: () => paymentCandidates(),
  // Still unpaid for the same period.
  stillDue: async (c) => (await paymentCandidates(eq(users.id, c.userId))).some((r) => r.ref === c.ref),
  build: async (c, step, contact) => paymentFailedEmail(step, { firstName: contact.firstName, payUrl: await payUrl(c, step), firstCharge: c.firstCharge }),
};

/**
 * Lifecycle e-mails for customers, hourly: activation (subscribed, Telegram not linked: 1h, 24h, 72h), inactivity
 * (no workout: 7, 14, 21 days) and failed renewal (at once and after 4 days). Timing in lib/engine/email-sequences.ts;
 * claiming, retries and idempotency in ./email-sequence.ts. The audiences do not overlap: unlinked, linked and paid,
 * and past_due. Only inactivity is marketing (opt-out respected, unsubscribe link); the other two are service e-mails.
 */
export const lifecycleEmails = schedules.task({
  id: "lifecycle-emails",
  cron: "40 * * * *",
  machine: "micro",
  maxDuration: 300,
  run: async (payload) => {
    const now = payload.timestamp.getTime();
    let budget = MAX_SENDS;
    const run = async <C extends SequenceCandidate>(seq: EmailSequence<C>) => {
      const r = await runSequence(seq, now, budget);
      budget -= r.sent + r.failed;
      return r;
    };
    // Payment first: it is the one with money and a deadline on it.
    return { payment: await run(payment), activation: await run(activation), inactive: await run(inactive) };
  },
});
