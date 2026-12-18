import { and, desc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { db, exercises, routineDays, routineExercises, routines, setPositionRemovals, type MuscleGroup } from "@/db/client";
import { isUniqueViolation } from "@/lib/db-errors";
import type { PlanDay } from "@/lib/engine/session";
import { DAY_LETTERS, MAX_PLANNED_SETS } from "@/lib/routine-rules";

// Routines are versioned: saving writes a new version, so past sessions keep pointing at the days
// they were trained with. The latest version is the current routine.

export type RoutineDayFull = Omit<PlanDay, "exercises"> & {
  title: string;
  exercises: (PlanDay["exercises"][number] & { name: string; muscleGroup: MuscleGroup; aliases: string[]; order: number })[];
};

export { DAY_LETTERS, MAX_PLANNED_SETS } from "@/lib/routine-rules";

async function loadDays(where: SQL) {
  const rows = await db
    .select({
      dayId: routineDays.id,
      letter: routineDays.letter,
      title: routineDays.title,
      position: routineDays.position,
      exerciseId: routineExercises.exerciseId,
      order: routineExercises.order,
      plannedSets: routineExercises.plannedSets,
      name: exercises.name,
      muscleGroup: exercises.muscleGroup,
      aliases: exercises.aliases,
    })
    .from(routineDays)
    .leftJoin(routineExercises, eq(routineExercises.dayId, routineDays.id))
    .leftJoin(exercises, eq(exercises.id, routineExercises.exerciseId))
    .where(where)
    .orderBy(routineDays.position, routineExercises.order);

  const days = new Map<string, RoutineDayFull>();
  for (const r of rows) {
    const day = days.get(r.dayId) ?? { id: r.dayId, letter: r.letter, title: r.title, position: r.position, exercises: [] };
    days.set(r.dayId, day);
    if (r.exerciseId && r.name && r.muscleGroup) {
      day.exercises.push({
        exerciseId: r.exerciseId,
        plannedSets: r.plannedSets!,
        order: r.order!,
        name: r.name,
        muscleGroup: r.muscleGroup,
        aliases: r.aliases ?? [],
      });
    }
  }
  return [...days.values()];
}

/** Current routine (latest version), or null when the user has none. */
export async function loadRoutine(userId: string) {
  const [routine] = await db.select().from(routines).where(eq(routines.userId, userId)).orderBy(desc(routines.version)).limit(1);
  if (!routine) return null;
  return { id: routine.id, version: routine.version, days: await loadDays(eq(routineDays.routineId, routine.id)) };
}

export type Routine = NonNullable<Awaited<ReturnType<typeof loadRoutine>>>;

/** A single day by id (may belong to an older routine version, e.g. the one an open session started on). */
export async function loadDay(dayId: string) {
  const [day] = await loadDays(eq(routineDays.id, dayId));
  return day ?? null;
}

/**
 * `removedPositions`: sets the user deleted from that exercise ("the 2nd set"), in the order they were deleted, each
 * numbered as the plan was right before it. They only change how targets are numbered from now on: the logged sets
 * stay as they are. The caller rebuilds the targets of the returned `removedFrom` exercises after saving.
 */
export type RoutineInput = { title: string; exercises: { exerciseId: string; plannedSets: number; removedPositions?: number[] }[] }[];

/** A routine rule was broken. The message is written for the user; any other error's is not and must not be shown. */
export class RoutineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RoutineError";
  }
}

/** The routine changed since the version the save was edited from (or the same edit was already saved). */
export class StaleRoutineError extends RoutineError {
  constructor() {
    super("Seus treinos mudaram desde que você abriu a página. Recarregue para ver a versão atual.");
    this.name = "StaleRoutineError";
  }
}

/**
 * Saves a new routine version. Exercise ids must be global catalog entries or the user's own.
 *
 * `baseVersion` (the site editor): the version the client edited, 0 when it had none. The save then writes exactly
 * `baseVersion + 1`, so it is rejected (StaleRoutineError) when another save landed in between, and a retry of an edit
 * that was already saved fails on the unique (user_id, version) instead of recording its removals twice. The version
 * is the edit's identity: two different edits may both remove "the 2nd set". Without it (the bot's onboarding) the
 * save goes on top of the latest version.
 */
export async function saveRoutine(userId: string, days: RoutineInput, opts: { baseVersion?: number } = {}) {
  if (days.length === 0 || days.length > DAY_LETTERS.length) throw new RoutineError("A rotina precisa ter de 1 a 5 treinos.");

  const ids = [...new Set(days.flatMap((d) => d.exercises.map((e) => e.exerciseId)))];
  if (ids.length) {
    const allowed = await db
      .select({ id: exercises.id })
      .from(exercises)
      .where(and(inArray(exercises.id, ids), or(isNull(exercises.ownerUserId), eq(exercises.ownerUserId, userId))));
    if (allowed.length !== ids.length) throw new RoutineError("Exercício inválido na rotina.");
  }

  const [last] = await db
    .select({ version: routines.version })
    .from(routines)
    .where(eq(routines.userId, userId))
    .orderBy(desc(routines.version))
    .limit(1);
  const { baseVersion } = opts;
  if (baseVersion !== undefined && (last?.version ?? 0) !== baseVersion) throw new StaleRoutineError();
  const version = (last?.version ?? 0) + 1;
  const routineId = crypto.randomUUID();
  const dayRows = days.map((d, i) => ({
    id: crypto.randomUUID(),
    routineId,
    letter: DAY_LETTERS[i],
    title: d.title.trim().slice(0, 60),
    position: i + 1,
  }));
  const exerciseRows = days.flatMap((d, i) =>
    // A day lists each exercise once; duplicates keep the first occurrence.
    [...new Map(d.exercises.map((e) => [e.exerciseId, e])).values()].map((e, order) => ({
      dayId: dayRows[i].id,
      exerciseId: e.exerciseId,
      order: order + 1,
      plannedSets: Math.min(MAX_PLANNED_SETS, Math.max(1, Math.round(e.plannedSets))),
    })),
  );

  // Removals are exercise-wide: targets belong to the exercise, not to a day. The editor gives every occurrence of an
  // exercise the same removal list (removeSetEverywhere), so it is recorded once, from the first occurrence that has
  // one. Repeated positions in it are separate removals ("the 2nd set", twice) and are all kept, in order.
  const removalsByExercise = new Map<string, number[]>();
  for (const e of days.flatMap((d) => d.exercises)) {
    if (e.removedPositions?.length && !removalsByExercise.has(e.exerciseId)) removalsByExercise.set(e.exerciseId, e.removedPositions);
  }
  const removalRows = [...removalsByExercise].flatMap(([exerciseId, positions]) => positions.map((position) => ({ userId, exerciseId, position })));

  // neon-http batches run as one transaction; the unique (user_id, version) guards concurrent saves, so a save that
  // loses that race records no removal either. Removals are inserted in order: their ids keep it.
  try {
    await db.batch([
      db.insert(routines).values({ id: routineId, userId, version }),
      db.insert(routineDays).values(dayRows),
      ...(exerciseRows.length ? [db.insert(routineExercises).values(exerciseRows)] : []),
      ...(removalRows.length ? [db.insert(setPositionRemovals).values(removalRows)] : []),
    ]);
  } catch (err) {
    if (baseVersion !== undefined && isUniqueViolation(err)) throw new StaleRoutineError();
    throw err;
  }
  return { routineId, version, removedFrom: [...removalsByExercise.keys()] };
}

/** Global catalog plus the user's custom exercises. */
export function loadCatalog(userId: string) {
  return db
    .select({ id: exercises.id, name: exercises.name, muscleGroup: exercises.muscleGroup, aliases: exercises.aliases })
    .from(exercises)
    .where(or(isNull(exercises.ownerUserId), eq(exercises.ownerUserId, userId)))
    .orderBy(exercises.name);
}

/**
 * Renames an exercise for one user. The global catalog is shared, so a catalog exercise is never edited:
 * the user gets their own copy under the new name. A custom exercise is renamed in place, keeping its history.
 */
export async function renameExerciseForUser(userId: string, exerciseId: string, name: string) {
  const [current] = await db
    .select({ id: exercises.id, name: exercises.name, muscleGroup: exercises.muscleGroup, ownerUserId: exercises.ownerUserId, aliases: exercises.aliases })
    .from(exercises)
    .where(and(eq(exercises.id, exerciseId), or(isNull(exercises.ownerUserId), eq(exercises.ownerUserId, userId))));
  if (!current) throw new RoutineError("Exercício inválido na rotina.");

  const clean = name.trim().replace(/\s+/g, " ").slice(0, 80);
  if (clean.toLowerCase() === current.name.toLowerCase()) return { id: current.id, name: current.name };

  if (current.ownerUserId === null) return ensureCustomExercise(userId, clean, current.muscleGroup);

  const label = clean.charAt(0).toUpperCase() + clean.slice(1);
  const [existing] = await db
    .select({ id: exercises.id, name: exercises.name })
    .from(exercises)
    .where(and(eq(exercises.ownerUserId, userId), eq(exercises.name, label)));
  if (existing) return existing;

  const alias = clean.toLowerCase();
  try {
    // The alias is appended in SQL (not from the row read above), so a concurrent rename cannot drop it.
    const [row] = await db
      .update(exercises)
      .set({
        name: label,
        aliases: sql`case when ${alias} = any(${exercises.aliases}) then ${exercises.aliases} else array_append(${exercises.aliases}, ${alias}::text) end`,
      })
      .where(eq(exercises.id, current.id))
      .returning({ id: exercises.id, name: exercises.name });
    return row;
  } catch (err) {
    // A concurrent create/rename took this name between the check above and the write (unique owner+name):
    // the outcome is the same as finding it there.
    if (!isUniqueViolation(err)) throw err;
    const [taken] = await db
      .select({ id: exercises.id, name: exercises.name })
      .from(exercises)
      .where(and(eq(exercises.ownerUserId, userId), eq(exercises.name, label)));
    if (taken) return taken;
    throw err;
  }
}

/** Custom exercise owned by the user; reuses an existing one with the same name. */
export async function ensureCustomExercise(userId: string, name: string, muscleGroup: MuscleGroup) {
  const clean = name.trim().replace(/\s+/g, " ").slice(0, 80);
  const label = clean.charAt(0).toUpperCase() + clean.slice(1);
  const [row] = await db
    .insert(exercises)
    .values({ name: label, muscleGroup, aliases: [clean.toLowerCase()], ownerUserId: userId })
    .onConflictDoUpdate({ target: [exercises.ownerUserId, exercises.name], set: { name: label } })
    .returning({ id: exercises.id, name: exercises.name });
  return row;
}
