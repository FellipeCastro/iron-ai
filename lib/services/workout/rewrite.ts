import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { appliedUpdates, db, exercises, sessions, type Session, type User } from "@/db/client";
import { loadDay } from "../routine";
import { planRewrite, type DesiredSet } from "@/lib/engine/rewrite";
import { loadLog, MAX_WRITE_ATTEMPTS, recomputeTargets, sessionSetsAre, uuidArray } from "./log";
import { findOpenSession } from "./sessions";

// Applies a restated exercise ("na verdade foram 3 séries de 12 com 50") to the log; the plan comes from lib/engine/rewrite.

/** One set of an exercise as the bot shows it after a change. */
export type ExerciseSet = { setPosition: number; weight: number; reps: number; isExtra: boolean };

/** A closed workout can still be restated for this long after its last set (e.g. right after it auto-completed). */
const RECENT_MS = 3 * 3_600_000;

/** Valid sets of one exercise in one session, by position. */
export async function exerciseSets(userId: string, sessionId: string, exerciseId: string): Promise<ExerciseSet[]> {
  const log = await loadLog(userId, { sessionId, exerciseIds: [exerciseId] });
  return log
    .sort((a, b) => a.setPosition - b.setPosition)
    .map((s) => ({ setPosition: s.setPosition, weight: s.weight, reps: s.reps, isExtra: s.isExtra }));
}

/** The workout a restatement applies to: the open one, else the latest one if it saw a set recently. */
async function targetSession(userId: string, now: Date) {
  const open = await findOpenSession(userId);
  if (open) return open;
  const [latest] = await db.select().from(sessions).where(eq(sessions.userId, userId)).orderBy(desc(sessions.startedAt)).limit(1);
  return latest && now.getTime() - (latest.lastSetAt ?? latest.startedAt).getTime() <= RECENT_MS ? latest : null;
}

/**
 * Makes the exercise's sets in the current workout exactly `desired`. `exerciseId` null = the last exercise logged.
 * Null when there is no recent workout (or no exercise to infer): the caller treats the message as new sets.
 * Idempotent per Telegram update: the applied-update marker is claimed in the same statement as the writes.
 * The plan comes from the sets read before the write: if the session got or lost one meanwhile, nothing is written and
 * it is planned again, always for the workout and exercise chosen at the start. "conflict" when that workout was deleted
 * meanwhile: nothing is written, and the message must not become new sets or change another workout.
 */
export async function rewriteExerciseSets(user: User, exerciseId: string | null, desired: DesiredSet[], sourceUpdateId: number, now = new Date()) {
  let session: Session | null | undefined = await targetSession(user.id, now);
  if (!session) return null;
  const sessionId = session.id;
  const id = exerciseId ?? (await loadLog(user.id, { sessionId })).at(-1)?.exerciseId;
  if (!id) return null;

  for (let attempt = 0; attempt < MAX_WRITE_ATTEMPTS; attempt++) {
    const result = await tryRewrite(user, session, id, desired, sourceUpdateId, now);
    if (result !== "changed") return result;
    session = await db.query.sessions.findFirst({ where: and(eq(sessions.id, sessionId), eq(sessions.userId, user.id)) });
    if (!session) return "conflict" as const;
  }
  throw new Error("Could not rewrite sets: the session kept changing");
}

async function tryRewrite(user: User, session: Session, id: string, desired: DesiredSet[], sourceUpdateId: number, now: Date) {
  const sessionLog = await loadLog(user.id, { sessionId: session.id });
  const current = sessionLog.filter((s) => s.exerciseId === id);
  const day = session.dayId ? await loadDay(session.dayId) : null;
  // Same rule as assignSet: without a day nothing is extra; an exercise outside the day is always extra.
  const plannedSets = !day ? null : (day.exercises.find((e) => e.exerciseId === id)?.plannedSets ?? 0);
  const history = current.length ? [] : await loadLog(user.id, { exerciseIds: [id] });
  const fallbackWeight = current.at(-1)?.weight ?? history.at(-1)?.weight ?? 0;
  const { voids, inserts } = planRewrite(current, desired, plannedSets, fallbackWeight);
  const name =
    (current[0] ?? history[0])?.exerciseName ?? (await db.query.exercises.findFirst({ where: eq(exercises.id, id), columns: { name: true } }))?.name ?? "";

  if (voids.length === 0 && inserts.length === 0) {
    return { replay: false as const, changed: false, name, sessionId: session.id, sets: await exerciseSets(user.id, session.id, id) };
  }

  const lastCreated = sessionLog.reduce((max, s) => Math.max(max, s.createdAt.getTime()), session.startedAt.getTime());
  const insertCte = inserts.length
    ? sql`, inserted as (
        insert into set_entries (session_id, exercise_id, set_position, is_extra, weight, reps, supersedes_id, created_at)
        select v.* from (values ${sql.join(
          inserts.map(
            (r, i) =>
              sql`(${session.id}::uuid, ${id}::uuid, ${r.position}::smallint, ${r.isExtra}::boolean, ${r.weight}::numeric, ${r.reps}::smallint, ${r.supersedesId}::uuid, ${(r.createdAt ?? new Date(Math.max(lastCreated, now.getTime()) + i + 1)).toISOString()}::timestamptz)`,
          ),
          sql`, `,
        )}) as v(session_id, exercise_id, set_position, is_extra, weight, reps, supersedes_id, created_at)
        where exists (select 1 from claim)
        returning id
      )`
    : sql``;

  // One statement: the marker, the voids and the inserts land together or not at all. A concurrent correction of a
  // set being replaced trips the unique supersedes_id index, which rolls the whole statement back for a retry.
  // The session row is locked first, so the sets cannot change between the check (`fresh`) and the write.
  const [, written] = await db.batch([
    db.select({ id: sessions.id }).from(sessions).where(and(eq(sessions.id, session.id), eq(sessions.userId, user.id))).for("update"),
    db.execute(sql`
    with fresh as (select 1 from sessions where id = ${session.id}::uuid and ${sessionSetsAre(session.id, sessionLog.map((s) => s.id))}), claim as (
      insert into applied_updates (update_id, user_id, session_id, exercise_ids)
      select ${sourceUpdateId}::bigint, ${user.id}::uuid, ${session.id}::uuid, ${uuidArray([id])} from fresh
      on conflict (update_id) do nothing
      returning update_id
    ), voided as (
      update set_entries set voided_at = now()
      where id = any(${uuidArray(voids)}) and voided_at is null and session_id = ${session.id}::uuid and exists (select 1 from claim)
      returning id
    )${insertCte}
    select (select count(*) from claim)::int as claimed, (select count(*) from fresh)::int as fresh,
      (select count(*) from applied_updates where update_id = ${sourceUpdateId}::bigint)::int as applied_before
  `),
  ]);
  const { claimed, fresh, applied_before } = written.rows[0] as { claimed: number; fresh: number; applied_before: number };
  if (!claimed) return fresh || applied_before ? { replay: true as const } : ("changed" as const);

  if (inserts.some((r) => r.supersedesId === null) && !session.endedAt) {
    await db.update(sessions).set({ lastSetAt: now }).where(and(eq(sessions.id, session.id), eq(sessions.userId, user.id)));
  }
  await recomputeTargets(user.id, user.weightIncrementKg, await loadLog(user.id, { exerciseIds: [id] }), [id]);
  await db.update(appliedUpdates).set({ finalizedAt: new Date() }).where(and(eq(appliedUpdates.updateId, sourceUpdateId), isNull(appliedUpdates.finalizedAt)));
  return { replay: false as const, changed: true, name, sessionId: session.id, sets: await exerciseSets(user.id, session.id, id) };
}
