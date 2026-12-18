import { and, eq, isNull, sql } from "drizzle-orm";
import { appliedUpdates, db, sessions, users, type Session, type User } from "@/db/client";
import { recordsFor } from "@/lib/engine/records";
import { isInactive, isSessionComplete, nextExerciseFor, pickDayForSession, planSetRows, remainingNames, upNextFor, type PlannedSetRow, type UpNext } from "@/lib/engine/session";
import { loadDay, type Routine, type RoutineDayFull } from "../routine";
import { loadLog, loadTargets, MAX_WRITE_ATTEMPTS, recomputeTargets, sessionSetsAre, uuidArray } from "./log";
import { closeSession, dropSessionIfEmpty, findOpenSession, lastTrainedLetter, type ClosedSession } from "./sessions";

// Logging sets from the bot: idempotent per Telegram update, with targets, records and what comes next.

export type SetInput = { exerciseId: string; weight: number | null; reps: number; count: number };

/**
 * True when the Telegram update already wrote sets. A retried run (the first one failed after writing, before the
 * reply) must not log them again. The evidence is the `applied_updates` marker, written in the same transaction as the
 * sets and independent of them, so it survives the deletion of a set or of its emptied session. A marker that was
 * never finalized means the previous run died before rebuilding the targets: that work is resumed here.
 */
export async function updateAlreadyLogged(sourceUpdateId: number, userId: string) {
  const [row] = await db
    .select()
    .from(appliedUpdates)
    .where(and(eq(appliedUpdates.updateId, sourceUpdateId), eq(appliedUpdates.userId, userId)))
    .limit(1);
  if (!row) return false;
  if (!row.finalizedAt) {
    const [owner] = await db.select({ increment: users.weightIncrementKg }).from(users).where(eq(users.id, row.userId));
    // recomputeTargets throws if the history never settles, so the update is not finalized and stays repairable.
    if (owner && row.exerciseIds.length) await recomputeTargets(row.userId, owner.increment, await loadLog(row.userId, { exerciseIds: row.exerciseIds }), row.exerciseIds);
    await markUpdateFinalized(sourceUpdateId);
  }
  return true;
}

const markUpdateFinalized = (updateId: number) =>
  db.update(appliedUpdates).set({ finalizedAt: new Date() }).where(and(eq(appliedUpdates.updateId, updateId), isNull(appliedUpdates.finalizedAt)));

type NewSet = PlannedSetRow & { id: string; createdAt: Date };

/** Opens a session on the chosen day, else on the one the rotation picks. Undefined if another one is already open. */
async function openSession(userId: string, routine: Routine | null, firstExerciseId: string, now: Date, chosenLetter?: string | null): Promise<Session | undefined> {
  const chosen = chosenLetter ? routine?.days.find((d) => d.letter === chosenLetter) : undefined;
  const day = chosen ?? (routine ? pickDayForSession(routine.days, await lastTrainedLetter(userId), firstExerciseId) : null);
  const [session] = await db
    .insert(sessions)
    .values({ userId, dayId: day?.id ?? null, startedAt: now, lastSetAt: now })
    .onConflictDoNothing()
    .returning();
  return session;
}

/**
 * Publishes the planned sets if the session is still open with exactly the sets they were planned from (`readSetIds`).
 * Returns the ids written: null when the session changed (plan again), empty when the update's marker was already owned.
 *
 * One batch = one transaction. The session row is locked first, so the check and the write that follow see every set
 * committed before them and no other can land in between. With a source update, claim and sets are ONE statement (the
 * sets are selected from the claim CTE), so a lost claim inserts nothing, and a failure while inserting the sets rolls
 * the marker back with them, leaving the update claimable by a retry.
 */
async function writeSets(userId: string, sessionId: string, readSetIds: string[], rows: NewSet[], exerciseIds: string[], now: Date, sourceUpdateId?: number) {
  const source = sourceUpdateId ?? null;
  const claim =
    source === null
      ? sql`select 1 from fresh`
      : sql`insert into applied_updates (update_id, user_id, session_id, exercise_ids)
          select ${source}::bigint, ${userId}::uuid, ${sessionId}::uuid, ${uuidArray(exerciseIds)} from fresh
          on conflict (update_id) do nothing
          returning update_id`;
  const values = sql.join(
    rows.map(
      (r, i) =>
        sql`(${r.id}::uuid, ${sessionId}::uuid, ${r.exerciseId}::uuid, ${r.setPosition}::smallint, ${r.isExtra}::boolean, ${r.weight}::numeric, ${r.reps}::smallint, ${r.createdAt.toISOString()}::timestamptz, ${source}::bigint, ${source === null ? null : i}::smallint)`,
    ),
    sql`, `,
  );
  const [, result] = await db.batch([
    db.select({ id: sessions.id }).from(sessions).where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId))).for("update"),
    db.execute(sql`
      with fresh as (
        select 1 from sessions
        where id = ${sessionId}::uuid and user_id = ${userId}::uuid and ended_at is null and ${sessionSetsAre(sessionId, readSetIds)}
      ), claim as (${claim}), inserted as (
        insert into set_entries (id, session_id, exercise_id, set_position, is_extra, weight, reps, created_at, source_update_id, source_idx)
        select v.* from claim, (values ${values}) as v(id, session_id, exercise_id, set_position, is_extra, weight, reps, created_at, source_update_id, source_idx)
        on conflict (source_update_id, source_idx) where source_update_id is not null do nothing
        returning id
      ), touched as (
        update sessions set last_set_at = ${now.toISOString()}::timestamptz
        where id = ${sessionId}::uuid and user_id = ${userId}::uuid and exists (select 1 from inserted)
      )
      select (select count(*) from fresh)::int as fresh, (select coalesce(json_agg(id), '[]'::json) from inserted) as ids
    `),
  ]);
  const { fresh, ids } = result.rows[0] as { fresh: number; ids: string[] };
  return fresh ? ids : null;
}

/**
 * Appends sets to the open session (opening one if needed), recomputes targets and detects records.
 * A stale open session (90 min idle) is closed first and returned in `closedBefore`.
 * `chosenLetter`: day the user asked to train; it wins over the rotation when a new session opens.
 * `sourceUpdateId`: Telegram update that asked for these sets. With the row index it is unique, so a concurrent duplicate inserts nothing.
 *
 * Positions and extra flags are planned from the session's sets read before the write, so the write only happens if the
 * session is still open with those same sets (see writeSets); otherwise everything is read and planned again.
 */
export async function logSets(
  user: User,
  routine: Routine | null,
  inputs: SetInput[],
  now = new Date(),
  chosenLetter?: string | null,
  sourceUpdateId?: number,
) {
  const exerciseIds = [...new Set(inputs.map((i) => i.exerciseId))];
  let closedBefore: ClosedSession | null = null;
  let opened = false;
  let session: Session | undefined;
  let day: RoutineDayFull | null = null;
  let rows: NewSet[] = [];
  let inserted: string[] | null = null;

  for (let attempt = 0; inserted === null; attempt++) {
    if (attempt >= MAX_WRITE_ATTEMPTS) throw new Error("Could not log sets: the session kept changing");
    session = await findOpenSession(user.id);
    if (session && isInactive(session.lastSetAt ?? session.startedAt, now)) {
      closedBefore = (await closeSession(user, session.id, "inactive", routine)) ?? closedBefore;
      session = undefined;
    }
    if (!session) {
      session = await openSession(user.id, routine, inputs[0].exerciseId, now, chosenLetter);
      // A concurrent message opened it first (at most one open session per user): use that one.
      if (!session) continue;
      opened = true;
    }

    day = session.dayId ? await loadDay(session.dayId) : null;
    const [sessionSets, targets, priorLog] = await Promise.all([
      loadLog(user.id, { sessionId: session.id }),
      loadTargets(user.id, exerciseIds),
      loadLog(user.id, { exerciseIds }),
    ]);
    // After losing a race the sets go after the ones that got in first, even if those were created later than `now`.
    const lastCreated = attempt === 0 ? 0 : Math.max(0, ...sessionSets.map((s) => s.createdAt.getTime() + 1));
    const createdFrom = Math.max(now.getTime(), lastCreated);
    rows = planSetRows(day, sessionSets, priorLog, targets, inputs).map((r, i) => ({ id: crypto.randomUUID(), ...r, createdAt: new Date(createdFrom + i) }));
    inserted = await writeSets(user.id, session.id, sessionSets.map((s) => s.id), rows, exerciseIds, now, sourceUpdateId);
  }
  if (!session) throw new Error("Unreachable: sets are only written to a session");

  // Only rows that were actually persisted count. When the marker was already owned (a replayed or concurrent
  // duplicate update) nothing was written: report it distinctly so the caller neither announces sets nor closes the
  // session. A session we opened for nothing is dropped.
  const persistedIds = new Set(inserted);
  const written = rows.filter((r) => persistedIds.has(r.id));
  if (written.length === 0) {
    if (opened) await dropSessionIfEmpty(user.id, session.id);
    return { replay: true as const, closedBefore };
  }

  const [log, persistedSessionSets] = await Promise.all([loadLog(user.id, { exerciseIds }), loadLog(user.id, { sessionId: session.id })]);
  const newTargets = await recomputeTargets(user.id, user.weightIncrementKg, log, exerciseIds);
  if (sourceUpdateId !== undefined) await markUpdateFinalized(sourceUpdateId);
  const records = recordsFor(log, persistedIds);
  const names = new Map(log.map((s) => [s.exerciseId, s.exerciseName]));

  const allSessionSets = persistedSessionSets;
  const complete = isSessionComplete(day, allSessionSets);
  const remaining = remainingNames(day, allSessionSets);

  // Targets for what comes next. The exercise just logged has fresh targets; any other one is read from the table.
  const next = nextExerciseFor(day, allSessionSets, written.at(-1)!.exerciseId);
  let upNext: UpNext | null = null;
  if (next) {
    const byPosition = new Map<number, { weight: number; reps: number }>();
    if (newTargets.has(next.exerciseId)) {
      for (const [position, t] of newTargets.get(next.exerciseId)!) byPosition.set(position, t);
    } else {
      for (const t of (await loadTargets(user.id, [next.exerciseId])).get(next.exerciseId) ?? []) byPosition.set(t.position, t);
    }
    upNext = upNextFor(next, byPosition);
  }

  return {
    replay: false as const,
    closedBefore,
    sessionId: session.id,
    opened: opened && day ? { letter: day.letter, title: day.title } : null,
    upNext,
    items: written.map((r) => {
      const t = r.isExtra ? undefined : newTargets.get(r.exerciseId)?.get(r.setPosition);
      return {
        name: names.get(r.exerciseId) ?? "",
        setPosition: r.setPosition,
        weight: r.weight,
        reps: r.reps,
        isExtra: r.isExtra ?? false,
        record: records.get(r.id) ?? null,
        target: t ? { weight: t.weight, reps: t.reps } : null,
      };
    }),
    remaining,
    complete,
  };
}
