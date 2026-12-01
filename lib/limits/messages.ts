import { and, eq, sql } from "drizzle-orm";
import { db, messages, usageCounters } from "@/db/client";
import { numberEnv } from "@/lib/env";

// Free tier guard: per-user message caps (daily and monthly), counted on the user's local calendar.

// ASSUMPTIONS to tune with real usage (see ai_usage): a real workout is ~20-50 messages.
export const dailyMessageLimit = () => numberEnv("DAILY_MESSAGE_LIMIT", 60);
export const monthlyMessageLimit = () => numberEnv("MONTHLY_MESSAGE_LIMIT", 1000);

/** Counts one message for the user on their local date and returns the new total. */
export async function countMessage(userId: string, date: string) {
  const [row] = await db
    .insert(usageCounters)
    .values({ userId, date, count: 1 })
    .onConflictDoUpdate({ target: [usageCounters.userId, usageCounters.date], set: { count: sql`${usageCounters.count} + 1` } })
    .returning({ count: usageCounters.count });
  return row.count;
}

export type Admission = {
  /** True when the update passed both caps and may be enqueued. */
  admitted: boolean;
  /** Which cap turned it away, if any. */
  rejectedBy?: "daily" | "monthly";
  /** The user's counts right after this message was counted (undefined when an earlier delivery already decided). */
  daily?: number;
  monthly?: number;
};

/**
 * Counts the update against the caps and commits the verdict on its `messages` row in ONE transaction (db.batch):
 * "admitting" -> "received" (admitted) or "ignored" (over a cap). The row lock taken first makes a concurrent
 * redelivery wait for the verdict, and the count only happens while the row is still "admitting", so repeats never
 * burn quota twice. Enqueue only after this resolves with admitted: true; a retry after a failed enqueue finds the
 * row already "received" and is admitted without being counted again.
 */
export async function admitMessage(updateId: number, userId: string, date: string, dailyLimit: number, monthlyLimit: number): Promise<Admission> {
  const monthStart = `${date.slice(0, 7)}-01`;
  const [, , bump, verdict] = await db.batch([
    // User lock, taken before any read or write: admissions of one user on different local dates all touch the month
    // total, so they run one at a time and each sees the increments the earlier ones committed. Held until commit.
    db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`),
    // Row lock: serializes concurrent deliveries of the same update.
    db.update(messages).set({ status: sql`${messages.status}` }).where(and(eq(messages.updateId, updateId), eq(messages.status, "admitting"))),
    db.execute(sql`
      insert into usage_counters (user_id, date, count)
      select ${userId}::uuid, ${date}::date, 1
      where exists (select 1 from messages where update_id = ${updateId} and status = 'admitting')
      on conflict (user_id, date) do update set count = usage_counters.count + 1
      returning count`),
    db.execute(sql`
      update messages set status = case
        when (select count from usage_counters where user_id = ${userId}::uuid and date = ${date}::date) > ${dailyLimit}
          or (select coalesce(sum(count), 0) from usage_counters where user_id = ${userId}::uuid and date >= ${monthStart}::date and date < (${monthStart}::date + interval '1 month')::date) > ${monthlyLimit}
        then 'ignored'::message_status else 'received'::message_status end
      where update_id = ${updateId} and status = 'admitting'
      returning status::text as status,
        (select coalesce(sum(count), 0)::int from usage_counters where user_id = ${userId}::uuid and date >= ${monthStart}::date and date < (${monthStart}::date + interval '1 month')::date) as monthly`),
  ]);

  const counted = bump.rows[0] as { count: number } | undefined;
  const decided = verdict.rows[0] as { status: string; monthly: number } | undefined;
  if (!counted || !decided) {
    // An earlier or concurrent delivery already committed the verdict.
    const existing = await db.query.messages.findFirst({ where: eq(messages.updateId, updateId), columns: { status: true } });
    return { admitted: existing?.status === "received" };
  }
  const daily = Number(counted.count);
  const monthly = Number(decided.monthly);
  if (decided.status === "received") return { admitted: true, daily, monthly };
  return { admitted: false, rejectedBy: daily > dailyLimit ? "daily" : "monthly", daily, monthly };
}

export async function messagesToday(userId: string, date: string) {
  const row = await db.query.usageCounters.findFirst({
    where: (t, { and, eq }) => and(eq(t.userId, userId), eq(t.date, date)),
  });
  return row?.count ?? 0;
}
