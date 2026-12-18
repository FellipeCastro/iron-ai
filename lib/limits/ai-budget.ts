import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { aiReservations, aiUsage, aiUsageUser, serviceDb } from "@/db/client";
import { aiCostUsd, type TokenUsage } from "@/lib/ai/pricing";
import { numberEnv } from "@/lib/env";

// OpenAI spend guards: a per-user daily ceiling, a global daily ceiling and a separate small ceiling for the
// (expensive) fallback model. The spend tables belong to the server: they always go through serviceDb, also when the
// call comes from inside runAsBot, whose role cannot touch them.

export const dailyBudgetUsd = () => numberEnv("OPENAI_DAILY_BUDGET_USD", 5);
/** Per user and UTC day. A typical user spends ~US$ 0.02/day; 60 messages cost ~US$ 0.12. */
export const userDailyBudgetUsd = () => numberEnv("OPENAI_USER_DAILY_BUDGET_USD", 0.25);
/** Part of the global budget the fallback model may use per day. */
export const fallbackDailyBudgetUsd = () => numberEnv("OPENAI_FALLBACK_DAILY_BUDGET_USD", 1);
const ALERT_SHARE = 0.8;

const utcDate = (now = new Date()) => now.toISOString().slice(0, 10);

export class BudgetExceededError extends Error {
  constructor() {
    super("OpenAI daily budget exceeded");
  }
}

export class UserBudgetExceededError extends Error {
  constructor() {
    super("OpenAI per-user daily budget exceeded");
  }
}

// A paid call is first RESERVED: an estimate is added to the global and the user's daily cost, together with its
// ai_reservations row, in one transaction that only succeeds while `cost + estimate <= ceiling` holds for both.
// Checking and then paying lets every call in flight pass the same check (a burst overshoots the ceiling by the
// burst size). recordAiUsage then swaps the estimate for the real cost, and releaseAiBudget gives it back when the
// call fails. Estimates keep up to 4 decimals (the column scale).
export const parseEstimateUsd = () => numberEnv("OPENAI_PARSE_ESTIMATE_USD", 0.003);
export const fallbackEstimateUsd = () => numberEnv("OPENAI_FALLBACK_ESTIMATE_USD", 0.02);

export type AiReservation = {
  /** ai_reservations row: lets a failed release be retried (releaseAiBudget is idempotent per id). */
  id: string;
  date: string;
  userId: string;
  /** Held on the global and the user's daily cost. */
  usd: number;
  /** Held on the fallback ceiling only (see reserveFallback). */
  fallbackUsd: number;
};

const rowsOf = (res: unknown) => (Array.isArray(res) ? res : (res as { rows: unknown[] }).rows) as Record<string, unknown>[];

/**
 * Reserves `usd` against the global and the user's daily ceilings: either both holds and the reservation row commit,
 * or nothing does. Throws when `cost + usd` would pass either ceiling (the global one is checked first).
 */
export async function reserveAiBudget(userId: string, usd: number): Promise<AiReservation> {
  const date = utcDate();
  const [, , res] = await serviceDb.batch([
    // Today's rows must exist before the reservation locks them (a row inserted inside the CTE is not visible to
    // its sibling statements). Zero-cost rows change nothing.
    serviceDb.insert(aiUsage).values({ date }).onConflictDoNothing({ target: aiUsage.date }),
    serviceDb.insert(aiUsageUser).values({ userId, date }).onConflictDoNothing({ target: [aiUsageUser.userId, aiUsageUser.date] }),
    // One statement: both rows are locked (global first, then user, the same order as releaseAiBudget), the
    // ceilings are checked against the locked, current values, and the two holds and the reservation row are
    // written only when both fit. Concurrent reservations wait on the locks and see each other's holds.
    serviceDb.execute(sql`
      with g as (
        select cost_usd from ai_usage where date = ${date}::date for update
      ), u as (
        select cost_usd from ai_usage_user where user_id = ${userId}::uuid and date = ${date}::date for update
      ), fits as (
        select (select cost_usd from g) + ${usd}::numeric <= ${dailyBudgetUsd()}::numeric as global_ok,
               (select cost_usd from u) + ${usd}::numeric <= ${userDailyBudgetUsd()}::numeric as user_ok
      ), held_global as (
        update ai_usage set cost_usd = cost_usd + ${usd}::numeric
        where date = ${date}::date and (select global_ok and user_ok from fits)
        returning 1
      ), held_user as (
        update ai_usage_user set cost_usd = cost_usd + ${usd}::numeric
        where user_id = ${userId}::uuid and date = ${date}::date and (select global_ok and user_ok from fits)
        returning 1
      ), reservation as (
        insert into ai_reservations (user_id, date, usd)
        select ${userId}::uuid, ${date}::date, ${usd}::numeric where (select global_ok and user_ok from fits)
        returning id
      )
      select global_ok, user_ok, (select id from reservation) as id from fits`),
  ]);
  const row = rowsOf(res)[0] as { global_ok: boolean; user_ok: boolean; id: string | null } | undefined;
  if (!row?.global_ok) throw new BudgetExceededError();
  if (!row.user_ok) throw new UserBudgetExceededError();
  return { id: row.id!, date, userId, usd, fallbackUsd: 0 };
}

/** Reserves `usd` against today's fallback ceiling. False when it is already spent (the fallback bills ~7x the primary). */
export async function reserveFallback(reservation: AiReservation, usd: number) {
  // One statement: the ceiling hold and its record on the reservation row commit together, so a release always
  // gives back exactly what was held.
  const res = await serviceDb.execute(sql`
    with held as (
      update ai_usage set fallback_cost_usd = fallback_cost_usd + ${usd}
      where date = ${reservation.date}::date and fallback_cost_usd < ${fallbackDailyBudgetUsd()}
      returning date
    ), mark as (
      update ai_reservations set fallback_usd = fallback_usd + ${usd}
      where id = ${reservation.id}::uuid and closed_at is null and exists (select 1 from held)
      returning id
    )
    select (select count(*) from held)::int as held, (select count(*) from mark)::int as marked`);
  const row = rowsOf(res)[0];
  if (!Number(row?.held)) return false;
  reservation.fallbackUsd += usd;
  return true;
}

/**
 * Gives a reservation back when the call did not happen or failed. Idempotent: the row is closed and the amounts it
 * holds are subtracted in ONE statement, so a retry (or a later sweep) after an earlier release committed finds it
 * closed and subtracts nothing. Do not call it after recordAiUsage (which closes the row itself).
 */
export async function releaseAiBudget(reservation: Pick<AiReservation, "id">) {
  const res = await serviceDb.execute(sql`
    with claim as (
      update ai_reservations set closed_at = now()
      where id = ${reservation.id}::uuid and closed_at is null
      returning date, user_id, usd, fallback_usd
    ), global as (
      update ai_usage set cost_usd = ai_usage.cost_usd - claim.usd, fallback_cost_usd = ai_usage.fallback_cost_usd - claim.fallback_usd
      from claim where ai_usage.date = claim.date
      returning 1
    ), per_user as (
      update ai_usage_user set cost_usd = ai_usage_user.cost_usd - claim.usd
      from claim where ai_usage_user.user_id = claim.user_id and ai_usage_user.date = claim.date
      returning 1
    )
    select count(*)::int as released from claim`);
  return Number(rowsOf(res)[0]?.released) > 0;
}

/**
 * Recovery for releases that failed (or processes that died mid-call): releases every reservation still open after
 * `olderThanMs`, long past any OpenAI timeout. Safe to run concurrently and repeatedly.
 */
export async function releaseStaleReservations(olderThanMs = 30 * 60_000, limit = 200) {
  const stale = await serviceDb
    .select({ id: aiReservations.id })
    .from(aiReservations)
    .where(and(isNull(aiReservations.closedAt), lt(aiReservations.createdAt, new Date(Date.now() - olderThanMs))))
    .limit(limit);
  let released = 0;
  for (const { id } of stale) if (await releaseAiBudget({ id })) released++;
  return released;
}

/** Release for a failure path: one retry, then leave the open row for releaseStaleReservations. Never throws. */
export async function releaseAiBudgetSafe(reservation: Pick<AiReservation, "id">) {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await releaseAiBudget(reservation);
      return;
    } catch {
      // The reservation row stays open; the periodic sweep retries.
    }
  }
}

/**
 * Records one OpenAI call and settles its reservation (the estimate is replaced by the real cost, on the day it was
 * reserved). Returns true the first time the day crosses the alert threshold.
 */
export async function recordAiUsage(userId: string, model: string, usage: TokenUsage, fallback: boolean, reservation?: AiReservation) {
  const cost = aiCostUsd(model, usage);
  const date = reservation?.date ?? utcDate();
  // Close the reservation first. If a sweep already released it, nothing is held any more and the full cost is
  // added; claiming before settling means a crash in between over-counts (safe) instead of subtracting twice.
  let held = 0;
  let heldFallback = 0;
  if (reservation) {
    const [claimed] = await serviceDb
      .update(aiReservations)
      .set({ closedAt: new Date() })
      .where(and(eq(aiReservations.id, reservation.id), isNull(aiReservations.closedAt)))
      .returning({ usd: aiReservations.usd, fallbackUsd: aiReservations.fallbackUsd });
    held = claimed?.usd ?? 0;
    heldFallback = claimed?.fallbackUsd ?? 0;
  }
  const [row] = await serviceDb
    .insert(aiUsage)
    .values({
      date,
      requests: 1,
      inputTokens: usage.inputTokens,
      cachedInputTokens: usage.cachedInputTokens,
      outputTokens: usage.outputTokens,
      costUsd: cost,
      fallbackCostUsd: fallback ? cost : 0,
    })
    .onConflictDoUpdate({
      target: aiUsage.date,
      set: {
        requests: sql`${aiUsage.requests} + 1`,
        inputTokens: sql`${aiUsage.inputTokens} + ${usage.inputTokens}`,
        cachedInputTokens: sql`${aiUsage.cachedInputTokens} + ${usage.cachedInputTokens}`,
        outputTokens: sql`${aiUsage.outputTokens} + ${usage.outputTokens}`,
        costUsd: sql`${aiUsage.costUsd} + ${cost - held}`,
        fallbackCostUsd: sql`${aiUsage.fallbackCostUsd} + ${(fallback ? cost : 0) - heldFallback}`,
      },
    })
    .returning();

  await serviceDb
    .insert(aiUsageUser)
    .values({ userId, date, requests: 1, costUsd: cost })
    .onConflictDoUpdate({
      target: [aiUsageUser.userId, aiUsageUser.date],
      set: { requests: sql`${aiUsageUser.requests} + 1`, costUsd: sql`${aiUsageUser.costUsd} + ${cost - held}` },
    });

  if (row.costUsd < dailyBudgetUsd() * ALERT_SHARE || row.alertedAt) return false;
  // Only one caller wins the update, so the alert fires once per day.
  const claimed = await serviceDb
    .update(aiUsage)
    .set({ alertedAt: new Date() })
    .where(sql`${aiUsage.date} = ${date} and ${aiUsage.alertedAt} is null`)
    .returning({ date: aiUsage.date });
  return claimed.length > 0;
}
