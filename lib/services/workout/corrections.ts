import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { appliedUpdates, db, sessions, setEntries, type User } from "@/db/client";
import { loadLog, recomputeTargets, type LogRow } from "./log";
import { findOpenSession, ownSessionIds } from "./sessions";

// Corrections and removals asked through the bot ("na verdade foram 12", "apaga a última"). The site reuses
// applyCorrection/applyDelete by set id.

export type SetSelector = { exerciseId: string | null; setNumber: number | null };

/**
 * The set a correction/removal refers to: within the open session (or the latest one), the given set of
 * the given exercise, defaulting to its last set, or simply the last set logged.
 */
async function findSet(userId: string, selector: SetSelector) {
  const open = await findOpenSession(userId);
  const [latest] = open ? [open] : await db.select().from(sessions).where(eq(sessions.userId, userId)).orderBy(desc(sessions.startedAt)).limit(1);
  if (!latest) return null;

  let sets = await loadLog(userId, { sessionId: latest.id });
  if (selector.exerciseId) sets = sets.filter((s) => s.exerciseId === selector.exerciseId);
  if (selector.setNumber !== null) return sets.find((s) => s.setPosition === selector.setNumber) ?? null;
  return sets.at(-1) ?? null;
}

export async function correctSet(user: User, selector: SetSelector, change: { weight: number | null; reps: number | null }) {
  const old = await findSet(user.id, selector);
  return old ? applyCorrection(user, old, change) : null;
}

export async function applyCorrection(user: User, old: LogRow, change: { weight: number | null; reps: number | null }) {
  const to = { weight: change.weight ?? old.weight, reps: change.reps ?? old.reps };
  const item = { name: old.exerciseName, sessionId: old.sessionId, exerciseId: old.exerciseId, setPosition: old.setPosition, from: { weight: old.weight, reps: old.reps }, to };
  // Nothing to change: no write, and the caller says so instead of announcing a correction.
  if (to.weight === old.weight && to.reps === old.reps) return { item, target: null, unchanged: true };

  // One statement: the replacement is inserted from the row this very statement voided. If another correction or a
  // delete got there first, the row is no longer valid, nothing is voided and nothing is inserted (the unique
  // supersedes_id index is the backstop). `old` was read earlier and may be stale, so it only supplies the ids.
  // The session row is locked before the set, as every other write to a workout does: the insert needs it (foreign
  // key), and taking it after the set would deadlock with a save that holds the session and waits for the set.
  const [, written] = await db.batch([
    db.select({ id: sessions.id }).from(sessions).where(and(eq(sessions.id, old.sessionId), eq(sessions.userId, user.id))).for("update"),
    db.execute(sql`
    with voided as (
      update set_entries set voided_at = now()
      where id = ${old.id} and voided_at is null and session_id in (select id from sessions where user_id = ${user.id})
      returning id, session_id, exercise_id, set_position, is_extra, created_at
    )
    insert into set_entries (session_id, exercise_id, set_position, is_extra, weight, reps, supersedes_id, created_at)
    select session_id, exercise_id, set_position, is_extra, ${to.weight}::numeric, ${to.reps}::smallint, id, created_at from voided
    returning id
  `),
  ]);
  if (written.rows.length === 0) return null;

  const log = await loadLog(user.id, { exerciseIds: [old.exerciseId] });
  const targets = await recomputeTargets(user.id, user.weightIncrementKg, log, [old.exerciseId]);
  const t = old.isExtra ? undefined : targets.get(old.exerciseId)?.get(old.setPosition);
  return { item, target: t ? { weight: t.weight, reps: t.reps } : null, unchanged: false };
}

/**
 * `sourceUpdateId`: Telegram update that asked for the removal. Its applied-update marker is claimed in the same
 * statement that voids the set, so a retried update (the first run failed before replying) is caught by
 * updateAlreadyLogged instead of voiding the set before it. Returns `{ replay: true }` when the marker was already owned.
 */
export async function deleteSet(user: User, selector: SetSelector, sourceUpdateId?: number) {
  const old = await findSet(user.id, selector);
  if (!old) return null;
  if (sourceUpdateId === undefined) return applyDelete(user, old);

  const written = await db.execute(sql`
    with claim as (
      insert into applied_updates (update_id, user_id, session_id, exercise_ids)
      values (${sourceUpdateId}, ${user.id}, ${old.sessionId}::uuid, array[${old.exerciseId}::uuid]::uuid[])
      on conflict (update_id) do nothing
      returning update_id
    ), voided as (
      update set_entries set voided_at = now()
      where id = ${old.id} and voided_at is null and exists (select 1 from claim)
        and session_id in (select id from sessions where user_id = ${user.id})
      returning id
    )
    select (select count(*) from claim)::int as claimed, (select count(*) from voided)::int as voided
  `);
  const { claimed, voided } = written.rows[0] as { claimed: number; voided: number };
  if (!claimed) return { replay: true as const };

  const log = await loadLog(user.id, { exerciseIds: [old.exerciseId] });
  await recomputeTargets(user.id, user.weightIncrementKg, log, [old.exerciseId]);
  await db.update(appliedUpdates).set({ finalizedAt: new Date() }).where(eq(appliedUpdates.updateId, sourceUpdateId));
  return voided ? deletedItem(old) : null;
}

/**
 * Null when the set is no longer valid: a correction replaced it, or another removal got there first. The targets are
 * rebuilt anyway, in case that other operation died before doing it.
 */
export async function applyDelete(user: User, old: LogRow) {
  const voided = await db
    .update(setEntries)
    .set({ voidedAt: new Date() })
    .where(and(eq(setEntries.id, old.id), isNull(setEntries.voidedAt), inArray(setEntries.sessionId, ownSessionIds(user.id))))
    .returning({ id: setEntries.id });
  const log = await loadLog(user.id, { exerciseIds: [old.exerciseId] });
  await recomputeTargets(user.id, user.weightIncrementKg, log, [old.exerciseId]);
  return voided.length > 0 ? deletedItem(old) : null;
}

const deletedItem = (old: LogRow) => ({
  replay: false as const,
  name: old.exerciseName,
  sessionId: old.sessionId,
  exerciseId: old.exerciseId,
  setPosition: old.setPosition,
  weight: old.weight,
  reps: old.reps,
});
