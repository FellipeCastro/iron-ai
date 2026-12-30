import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db, exercises, sessions, setEntries, type User } from "@/db/client";
import { isEditApplied, isEditCurrent, planSessionEdit, type CurrentSet, type SessionEdit } from "@/lib/engine/session-edit";
import { loadDay } from "../routine";
import { loadLog, recomputeTargets, sessionSetsAre, uuidArray } from "./log";

type CurrentRow = CurrentSet & { createdAt: Date };

const loadCurrentSets = (userId: string, sessionId: string): Promise<CurrentRow[]> =>
  db
    .select({
      id: setEntries.id,
      exerciseId: setEntries.exerciseId,
      setPosition: setEntries.setPosition,
      isExtra: setEntries.isExtra,
      weight: setEntries.weight,
      reps: setEntries.reps,
      supersedesId: setEntries.supersedesId,
      requestId: setEntries.requestId,
      createdAt: setEntries.createdAt,
    })
    .from(setEntries)
    .innerJoin(sessions, eq(sessions.id, setEntries.sessionId))
    .where(and(eq(sessions.userId, userId), eq(sessions.id, sessionId), isNull(setEntries.voidedAt)));

/**
 * Saves every change made to a workout on its page, all together or none. "conflict" when the workout no longer has
 * the sets the page showed (another tab, the bot): no set is written. Repeating a save that went through writes
 * nothing and answers "saved", redoing the target rebuild in case the first run died before it.
 */
export async function saveSessionEdit(user: User, sessionId: string, edit: SessionEdit): Promise<"saved" | "not_found" | "conflict"> {
  const session = await db.query.sessions.findFirst({ where: and(eq(sessions.id, sessionId), eq(sessions.userId, user.id)) });
  if (!session || !(await canUseExercises(user.id, edit.added.map((a) => a.exerciseId)))) return "not_found";

  const current = await loadCurrentSets(user.id, sessionId);
  if (!isEditApplied(current, edit)) {
    const written = isEditCurrent(current, edit) && (await writeEdit(user.id, session, current, edit));
    // Not written: either something else changed the workout, or this same save, sent twice, got there first.
    if (!written && !isEditApplied(await loadCurrentSets(user.id, sessionId), edit)) {
      // This save may have gone through, died before the targets and been corrected since: rebuild them from the log as it is now.
      await rebuildSessionTargets(user, sessionId);
      return "conflict";
    }
  }
  await rebuildSessionTargets(user, sessionId);
  return "saved";
}

/** Whether every exercise is from the catalog or the user's own. */
async function canUseExercises(userId: string, ids: string[]) {
  const wanted = [...new Set(ids)];
  if (!wanted.length) return true;
  const found = await db
    .select({ id: exercises.id })
    .from(exercises)
    .where(and(inArray(exercises.id, wanted), or(isNull(exercises.ownerUserId), eq(exercises.ownerUserId, userId))));
  return found.length === wanted.length;
}

/** Writes the edit if the workout's sets are still `current`. False when they changed: nothing is written. */
async function writeEdit(userId: string, session: { id: string; dayId: string | null; startedAt: Date }, current: CurrentRow[], edit: SessionEdit) {
  const day = session.dayId ? await loadDay(session.dayId) : null;
  const { replaced, removed, added } = planSessionEdit(day, current, edit);
  const lastCreated = current.reduce((max, s) => Math.max(max, s.createdAt.getTime()), session.startedAt.getTime());

  const replacedCte = replaced.length
    ? sql`, replaced as (
        insert into set_entries (session_id, exercise_id, set_position, is_extra, weight, reps, supersedes_id, created_at)
        select v.session_id, v.exercise_id, v.set_position, v.is_extra, n.weight, n.reps, v.id, v.created_at
        from voided v join (values ${sql.join(
          replaced.map((r) => sql`(${r.id}::uuid, ${r.weight}::numeric, ${r.reps}::smallint)`),
          sql`, `,
        )}) as n(id, weight, reps) on n.id = v.id
      )`
    : sql``;
  // New sets go after the last one of the workout, in the order they were added.
  const addedCte = added.length
    ? sql`, added as (
        insert into set_entries (session_id, exercise_id, set_position, is_extra, weight, reps, request_id, created_at)
        select n.* from (values ${sql.join(
          added.map(
            (a, i) =>
              sql`(${session.id}::uuid, ${a.exerciseId}::uuid, ${a.setPosition}::smallint, ${a.isExtra}::boolean, ${a.weight}::numeric, ${a.reps}::smallint, ${a.requestId}::uuid, ${new Date(lastCreated + i + 1).toISOString()}::timestamptz)`,
          ),
          sql`, `,
        )}) as n(session_id, exercise_id, set_position, is_extra, weight, reps, request_id, created_at)
        where exists (select 1 from fresh)
      )`
    : sql``;

  // One batch = one transaction. The locks come first: the session row holds back new sets (through their foreign key)
  // and the set rows hold back corrections and removals. The write then runs as a new statement that sees everything
  // committed before it, checks the sets are still the ones planned from, and lands whole or not at all. A request id
  // already used by a set that was removed since also counts as a change, so a late retry does not bring it back.
  const [, , written] = await db.batch([
    db.select({ id: sessions.id }).from(sessions).where(and(eq(sessions.id, session.id), eq(sessions.userId, userId))).for("update"),
    db.select({ id: setEntries.id }).from(setEntries).where(and(eq(setEntries.sessionId, session.id), isNull(setEntries.voidedAt))).orderBy(setEntries.id).for("update"),
    db.execute(sql`
      with fresh as (
        select 1 from sessions
        where id = ${session.id}::uuid and user_id = ${userId}::uuid
          and ${sessionSetsAre(session.id, current.map((s) => s.id))}
          and not exists (select 1 from set_entries r where r.session_id = ${session.id}::uuid and r.request_id = any(${uuidArray(added.map((a) => a.requestId))}))
      ), voided as (
        update set_entries set voided_at = now()
        where id = any(${uuidArray([...removed, ...replaced.map((r) => r.id)])}) and session_id = ${session.id}::uuid
          and voided_at is null and exists (select 1 from fresh)
        returning id, session_id, exercise_id, set_position, is_extra, created_at
      )${replacedCte}${addedCte}
      select count(*)::int as fresh from fresh
    `),
  ]);
  return (written.rows[0] as { fresh: number }).fresh > 0;
}

/** Rebuilds the targets of every exercise the workout has or had: a removed one no longer counts for its own. */
async function rebuildSessionTargets(user: User, sessionId: string) {
  const touched = await db.selectDistinct({ exerciseId: setEntries.exerciseId }).from(setEntries).where(eq(setEntries.sessionId, sessionId));
  const exerciseIds = touched.map((t) => t.exerciseId);
  if (exerciseIds.length) await recomputeTargets(user.id, user.weightIncrementKg, await loadLog(user.id, { exerciseIds }), exerciseIds);
}
