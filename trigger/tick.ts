import { idempotencyKeys, schedules } from "@trigger.dev/sdk";
import { and, eq, gte, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { db, reminderLog, runAsBot, sessions, subscriptions, telegramLinks, users } from "@/db/client";
import { isReminderDue, localTime } from "@/lib/engine/reminders";
import { INACTIVITY_MINUTES } from "@/lib/engine/session";
import { ACCESS_STATUSES, hasAccess } from "@/lib/services/access";
import { planView } from "@/lib/services/reports";
import { loadRoutine } from "@/lib/services/routine";
import { findOpenSession, nextRoutineDay } from "@/lib/services/workout";
import { sendMessage, TelegramError, wasNotDelivered } from "@/lib/telegram/client";
import * as render from "@/lib/telegram/render";
import { enqueue } from "@/lib/trace";
import { closeInactiveSession } from "./close-session";
import { errorAttrs, log } from "./log";

/**
 * Global 15-minute tick: closes idle sessions and sends training-day reminders. Every 15 minutes is
 * enough (idle close is 90 min, reminders have a 120 min window) and, being above Neon's 5-minute
 * scale-to-zero, lets the database sleep between ticks. Safe to run twice: session closes are deduped
 * by idempotency key and reminders by the (user, local date) row.
 */
export const tick = schedules.task({
  id: "tick",
  cron: "*/15 * * * *",
  machine: "micro",
  maxDuration: 240,
  run: async (payload) => {
    const now = payload.timestamp;
    const closes = await closeIdleSessions(now);
    const reminders = await sendReminders(now);
    // Runs every 15 minutes: only ticks that did something are worth a log.
    if (closes || reminders.sent || reminders.failed || reminders.blocked) {
      log.info("Tick done", {
        sessions_closed: closes,
        reminders_sent: reminders.sent,
        reminders_failed: reminders.failed,
        reminders_blocked: reminders.blocked,
      });
    }
    return { closes, reminders };
  },
});

export async function closeIdleSessions(now: Date) {
  const cutoff = new Date(now.getTime() - INACTIVITY_MINUTES * 60_000);
  const idle = await db
    .select({ id: sessions.id, userId: sessions.userId, lastSetAt: sessions.lastSetAt, startedAt: sessions.startedAt })
    .from(sessions)
    .where(and(isNull(sessions.endedAt), lt(sql`coalesce(${sessions.lastSetAt}, ${sessions.startedAt})`, cutoff)));
  if (idle.length === 0) return 0;

  const items = await Promise.all(
    idle.map(async (s) => ({
      payload: { sessionId: s.id },
      options: {
        // A run that finishes OK keeps its key (30 days by default; only failed runs release it). The run returns
        // { closed: false } when a set arrived after this query, so a key per session would make the session's NEXT
        // idle period reuse that finished run and never close. One key per idle period (its last activity) keeps
        // repeated ticks deduped without that trap.
        idempotencyKey: await idempotencyKeys.create(`close-${s.id}-${(s.lastSetAt ?? s.startedAt).getTime()}`, { scope: "global" }),
        concurrencyKey: s.userId,
        tags: [`user_${s.userId}`],
      },
    })),
  );
  await enqueue("close-inactive-session", ({ metadata }) =>
    closeInactiveSession.batchTrigger(items.map((item) => ({ ...item, options: { ...item.options, metadata } }))),
  );
  return idle.length;
}

async function sendReminders(now: Date) {
  const candidates = await db
    .select({ user: users, chatId: telegramLinks.chatId, subscription: subscriptions })
    .from(users)
    .innerJoin(telegramLinks, eq(telegramLinks.userId, users.id))
    .leftJoin(subscriptions, eq(subscriptions.userId, users.id))
    .where(
      and(
        isNotNull(users.reminderTime),
        sql`cardinality(${users.trainingDays}) > 0`,
        // Reminders are part of the product. This only narrows the read: hasAccess below has the last word (grace, period end).
        or(eq(users.complimentary, true), inArray(subscriptions.status, ACCESS_STATUSES)),
      ),
    );

  let sent = 0;
  let failed = 0;
  let blocked = 0;
  for (const { user, chatId, subscription } of candidates) {
    if (!hasAccess(subscription, user.complimentary)) continue;
    const local = localTime(now, user.timezone);
    if (!isReminderDue(local, user.reminderTime!, user.trainingDays)) continue;

    // Already training, or trained earlier today: no reminder.
    // Local midnight (timezone offsets are whole minutes, so seconds match UTC).
    const dayStart = new Date(now.getTime() - local.minutes * 60_000 - (now.getTime() % 60_000));
    const [open, today] = await runAsBot(user.id, () =>
      Promise.all([
        findOpenSession(user.id),
        db.query.sessions.findFirst({ where: and(eq(sessions.userId, user.id), gte(sessions.startedAt, dayStart)) }),
      ]),
    );
    if (open || today) continue;

    // Claim the (user, date) slot first; only the run that inserts the row sends.
    const claimed = await db.insert(reminderLog).values({ userId: user.id, date: local.date }).onConflictDoNothing().returning();
    if (claimed.length === 0) continue;

    let sending = false;
    try {
      const plan = await runAsBot(user.id, async () => planView(user.id, await nextRoutineDay(user.id, await loadRoutine(user.id))));
      sending = true;
      await sendMessage(chatId, render.reminder(plan));
      sent++;
    } catch (err) {
      if (err instanceof TelegramError && err.isBlocked) {
        blocked++;
        continue; // keep the row: do not retry a blocked chat today
      }
      failed++;
      if (sending && !wasNotDelivered(err)) {
        // It may have arrived: keep the row, a missed reminder is better than a repeated one.
        log.warn("Reminder answer lost, not retrying", { user_id: user.id, ...errorAttrs(err) });
        continue;
      }
      // Release the slot so the next tick retries.
      await db.delete(reminderLog).where(and(eq(reminderLog.userId, user.id), eq(reminderLog.date, local.date)));
      log.warn("Reminder failed, will retry next tick", { user_id: user.id, ...errorAttrs(err) });
    }
  }
  return { sent, failed, blocked };
}
