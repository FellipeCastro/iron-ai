import { and, eq, inArray, isNull, notExists, or, sql } from "drizzle-orm";
import { db, exercises, sessions, setEntries, type User } from "@/db/client";
import { loadDay } from "../routine";
import { applyCorrection, applyDelete } from "./corrections";
import { loadLog, recomputeTargets } from "./log";
import { dropSessionIfEmpty, ownSessionIds } from "./sessions";

// Edits made on the site, by set or session id: always scoped to the owner, with targets rebuilt afterwards.

const findSetById = async (userId: string, setId: string) => (await loadLog(userId, { setId }))[0] ?? null;

/** Corrects one set of the user's log, wherever it is in the history. Null when the set is not theirs. */
export async function editSetById(user: User, setId: string, change: { weight: number; reps: number }) {
  const old = await findSetById(user.id, setId);
  return old ? applyCorrection(user, old, change) : null;
}

/** Removes one set. Null when the set is not theirs or was corrected/removed meanwhile. A session left without sets is dropped, since the site has nothing to show for it. */
export async function deleteSetById(user: User, setId: string) {
  const old = await findSetById(user.id, setId);
  if (!old) return null;
  if (!(await applyDelete(user, old))) return null;
  return { sessionEmpty: await dropSessionIfEmpty(user.id, old.sessionId) };
}

/** Removes every set of one exercise from a session. A session left without sets is dropped. */
export async function deleteExerciseFromSession(user: User, sessionId: string, exerciseId: string) {
  const sets = await loadLog(user.id, { sessionId, exerciseIds: [exerciseId] });
  if (sets.length === 0) {
    // Repair path: a previous attempt may have voided the sets and then failed before rebuilding the targets,
    // so a retry lands here with nothing left to delete. Rebuilding is idempotent and cheap.
    await recomputeTargets(user.id, user.weightIncrementKg, await loadLog(user.id, { exerciseIds: [exerciseId] }), [exerciseId]);
    return null;
  }
  // One batch = one transaction (neon-http has no interactive ones). The row lock comes first, so concurrent
  // inserts (which take a key-share lock on the session via their FK) wait; the delete then runs as a new
  // statement that sees them and only removes the session if no valid set is left.
  const results = await db.batch([
    db.select({ id: sessions.id }).from(sessions).where(and(eq(sessions.id, sessionId), eq(sessions.userId, user.id))).for("update"),
    db
      .update(setEntries)
      .set({ voidedAt: new Date() })
      .where(
        and(
          eq(setEntries.sessionId, sessionId),
          eq(setEntries.exerciseId, exerciseId),
          isNull(setEntries.voidedAt),
          inArray(setEntries.sessionId, ownSessionIds(user.id)),
        ),
      ),
    db
      .delete(sessions)
      .where(
        and(
          eq(sessions.id, sessionId),
          eq(sessions.userId, user.id),
          notExists(db.select({ one: sql`1` }).from(setEntries).where(and(eq(setEntries.sessionId, sessionId), isNull(setEntries.voidedAt)))),
        ),
      )
      .returning({ id: sessions.id }),
  ]);
  await recomputeTargets(user.id, user.weightIncrementKg, await loadLog(user.id, { exerciseIds: [exerciseId] }), [exerciseId]);
  return { sessionEmpty: results[2].length > 0 };
}

/** This attempt already added a set, with other values: the first answer was lost and the user changed the form. */
export class SetAlreadyAddedError extends Error {
  constructor() {
    super("This request id already added a set with other values");
    this.name = "SetAlreadyAddedError";
  }
}

/**
 * Adds a set to a finished session from the site. It lands after the session's last set, keeping the
 * session's order, and counts as extra when the exercise is not in the day or its planned sets are done.
 *
 * `requestId` identifies the attempt and is saved on the set itself (unique per session), so repeating the request,
 * even at the same time, adds nothing: it only redoes the target rebuild, in case the first run died before it. The
 * same id with other values throws SetAlreadyAddedError.
 */
export async function addSetToSession(user: User, sessionId: string, input: { exerciseId: string; weight: number; reps: number; requestId?: string }) {
  const session = await db.query.sessions.findFirst({ where: and(eq(sessions.id, sessionId), eq(sessions.userId, user.id)) });
  if (!session) return null;
  const exercise = await db.query.exercises.findFirst({ where: and(eq(exercises.id, input.exerciseId), or(isNull(exercises.ownerUserId), eq(exercises.ownerUserId, user.id))) });
  if (!exercise) return null;

  const day = session.dayId ? await loadDay(session.dayId) : null;
  const planned = day?.exercises.find((e) => e.exerciseId === input.exerciseId);
  const exerciseId = sql`${input.exerciseId}::uuid`;
  // Same rules as assignSet, but read inside the insert so they see every set committed before it.
  const isExtra = !day
    ? sql`false`
    : !planned
      ? sql`true`
      : sql`count(*) filter (where e.exercise_id = ${exerciseId} and not e.is_extra) >= ${planned.plannedSets}`;

  // One batch = one transaction. The session row lock serializes concurrent additions: the insert runs as a new
  // statement after it, so it sees the sets of any addition that committed first and takes the next position.
  const [, inserted] = await db.batch([
    db.select({ id: sessions.id }).from(sessions).where(and(eq(sessions.id, sessionId), eq(sessions.userId, user.id))).for("update"),
    db.execute(sql`
      insert into set_entries (session_id, exercise_id, set_position, is_extra, weight, reps, request_id, created_at)
      select s.id, ${exerciseId},
        coalesce(max(e.set_position) filter (where e.exercise_id = ${exerciseId}), 0) + 1,
        ${isExtra},
        ${input.weight}::numeric, ${input.reps}::smallint, ${input.requestId ?? null}::uuid,
        greatest(s.started_at, max(e.created_at)) + interval '1 millisecond'
      from sessions s
      left join set_entries e on e.session_id = s.id and e.voided_at is null
      where s.id = ${sessionId}::uuid and s.user_id = ${user.id}::uuid
      group by s.id, s.started_at
      on conflict (session_id, request_id) where request_id is not null do nothing
      returning id
    `),
  ]);
  const saved = inserted.rows.length > 0 ? { exerciseId: input.exerciseId, same: true } : await findAddedSet(user.id, sessionId, input);
  if (!saved) return null;

  const log = await loadLog(user.id, { exerciseIds: [saved.exerciseId] });
  await recomputeTargets(user.id, user.weightIncrementKg, log, [saved.exerciseId]);
  if (!saved.same) throw new SetAlreadyAddedError();
  return true;
}

/**
 * The set a previous request with this id added, voided or not (a correction or deletion keeps the original row), and
 * whether it has the values asked for now. The weight is compared as the column stores it, rounded to 2 decimals.
 */
async function findAddedSet(userId: string, sessionId: string, input: { exerciseId: string; weight: number; reps: number; requestId?: string }) {
  if (!input.requestId) return null;
  const [row] = await db
    .select({
      exerciseId: setEntries.exerciseId,
      same: sql<boolean>`${setEntries.exerciseId} = ${input.exerciseId}::uuid and ${setEntries.weight} = ${input.weight}::numeric(6, 2) and ${setEntries.reps} = ${input.reps}::smallint`,
    })
    .from(setEntries)
    .where(and(eq(setEntries.sessionId, sessionId), eq(setEntries.requestId, input.requestId), inArray(setEntries.sessionId, ownSessionIds(userId))));
  return row ?? null;
}

/** Rebuilds the targets of exercises whose set positions were just removed from the plan (saveRoutine's `removedFrom`). */
export async function rebuildTargets(user: User, exerciseIds: string[]) {
  if (exerciseIds.length) await recomputeTargets(user.id, user.weightIncrementKg, await loadLog(user.id, { exerciseIds }), exerciseIds);
}

/** Deletes a whole session with its sets and rebuilds the targets of the exercises it touched. */
export async function deleteSessionById(user: User, sessionId: string) {
  const session = await db.query.sessions.findFirst({ where: and(eq(sessions.id, sessionId), eq(sessions.userId, user.id)) });
  if (!session) return false;
  const touched = await db.selectDistinct({ exerciseId: setEntries.exerciseId }).from(setEntries).where(eq(setEntries.sessionId, sessionId));
  await db.delete(sessions).where(and(eq(sessions.id, sessionId), eq(sessions.userId, user.id)));
  const exerciseIds = touched.map((t) => t.exerciseId);
  if (exerciseIds.length) await recomputeTargets(user.id, user.weightIncrementKg, await loadLog(user.id, { exerciseIds }), exerciseIds);
  return true;
}
