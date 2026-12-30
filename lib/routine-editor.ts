import type { DayLetter, ExerciseRef, RoutineDay, RoutineExercise } from "@/lib/data/types";
import { DAY_LETTERS, MAX_PLANNED_SETS } from "@/lib/routine-rules";
import { searchByName } from "@/lib/search";

// Pure state transformations of the routine editor (components/app/routine-editor.tsx). No React here.

/** Planned sets kept between 1 and MAX_PLANNED_SETS. */
export const clampSets = (sets: number) => Math.min(MAX_PLANNED_SETS, Math.max(1, sets));

/**
 * An exercise being edited. `removedPositions` lists the sets deleted since the last save, in order (see saveRoutine).
 * `savedSets` counts the leading slots that come from the saved plan; slots after it were added in this edit and have
 * no history to renumber. Absent until the sets are first changed (it then starts from `plannedSets`).
 */
export type EditedExercise = RoutineExercise & {
  removedPositions?: number[];
  savedSets?: number;
};

/** A row for an exercise added in this edit: none of its slots come from the saved plan. */
export const newExercise = (ref: ExerciseRef, plannedSets = 3): EditedExercise => ({ ...ref, plannedSets, targets: [], savedSets: 0 });

/** Changes the number of sets from the end: a slot added here is new, and a slot taken off the end stops counting as saved. */
export function resizeSets(e: EditedExercise, sets: number): EditedExercise {
  const plannedSets = clampSets(sets);
  return {
    ...e,
    plannedSets,
    savedSets: Math.min(e.savedSets ?? e.plannedSets, plannedSets),
  };
}

const dropPosition = (targets: RoutineExercise["targets"], position: number) =>
  targets.filter((t) => t.position !== position).map((t) => (t.position > position ? { ...t, position: t.position - 1 } : t));

/**
 * Deletes one set (0-based `index`) from the plan: the sets after it move up with their targets ("3rd set" becomes
 * the 2nd), and the removal is remembered so the save renumbers the targets from now on. A slot added in this edit
 * only leaves the draft: no removal is recorded for it. Keeps at least one set.
 */
export function removeSet(e: EditedExercise, index: number): EditedExercise {
  if (e.plannedSets <= 1 || index < 0 || index >= e.plannedSets) return e;
  const position = index + 1;
  const savedSets = e.savedSets ?? e.plannedSets;
  if (position > savedSets) return { ...e, plannedSets: e.plannedSets - 1, savedSets };
  return {
    ...e,
    plannedSets: e.plannedSets - 1,
    savedSets: savedSets - 1,
    targets: dropPosition(e.targets, position),
    removedPositions: [...(e.removedPositions ?? []), position],
  };
}

/**
 * removeSet on row `index` of day `letter`. Removals are exercise-wide (targets belong to the exercise, not to a day),
 * so the other days with the same exercise get the same renumbered targets and the same removal list, keeping their
 * own number of planned sets. The save records that list once per exercise (saveRoutine).
 */
export function removeSetEverywhere(days: RoutineDay[], letter: DayLetter, index: number, set: number): RoutineDay[] {
  const edited: EditedExercise | undefined = days.find((d) => d.letter === letter)?.exercises[index];
  if (!edited) return days;
  const after = removeSet(edited, set);
  const recorded = (after.removedPositions?.length ?? 0) > (edited.removedPositions?.length ?? 0);
  return days.map((d) => ({
    ...d,
    exercises: d.exercises.map((e: EditedExercise, i) => {
      if (d.letter === letter && i === index) return after;
      if (!recorded || e.id !== edited.id) return e;
      return {
        ...e,
        targets: dropPosition(e.targets, set + 1),
        removedPositions: after.removedPositions,
      };
    }),
  }));
}

/** The days as saved: the pending removals and slot origins are cleared. */
export const withoutRemovals = (days: RoutineDay[]): RoutineDay[] =>
  days.map((d) => ({
    ...d,
    exercises: d.exercises.map((e: EditedExercise) => {
      const saved = { ...e };
      delete saved.removedPositions;
      delete saved.savedSets;
      return saved;
    }),
  }));

/** First letter not used by any day, or undefined when all of them are taken. */
export const nextFreeLetter = (days: RoutineDay[]): DayLetter | undefined => DAY_LETTERS.find((l) => !days.some((d) => d.letter === l));

/** Removes a day; letters stay sequential (A, B, C…) so the rotation order is always obvious. */
export const removeDayAndReletter = (days: RoutineDay[], letter: DayLetter): RoutineDay[] =>
  days.filter((d) => d.letter !== letter).map((d, i) => ({ ...d, letter: DAY_LETTERS[i] }));

/** What the editor opens with: the saved days or, for someone who has none yet, an empty "A" to fill in. */
export const startingDays = (saved: RoutineDay[]): RoutineDay[] => (saved.length > 0 ? saved : [{ letter: "A", title: "Treino A", exercises: [] }]);

/** Whether the edited days differ from the last saved ones. */
export const isDirty = (days: RoutineDay[], saved: RoutineDay[]) => {
  // `savedSets` is bookkeeping, not a change: +1 then -1 set leaves nothing to save.
  const plain = (all: RoutineDay[]) => JSON.stringify(all, (key, value) => (key === "savedSets" ? undefined : value));
  return plain(days) !== plain(saved);
};

/** Catalog search, leaving out the exercises with the given ids (the ones already in the day). */
export const searchExcluding = (catalog: ExerciseRef[], excludeIds: Set<string>, query: string) =>
  searchByName(
    catalog.filter((c) => !excludeIds.has(c.id)),
    query,
  );

/** Input of saveRoutineAction: a name is only sent when the user changed it (non-empty and different from the saved one). */
export function routineSavePayload(days: RoutineDay[], saved: RoutineDay[]) {
  const savedNames = new Map(saved.flatMap((d) => d.exercises.map((e) => [e.id, e.name] as const)));
  return days.map((d) => ({
    title: d.title,
    exercises: d.exercises.map((e: EditedExercise) => ({
      id: e.id,
      plannedSets: e.plannedSets,
      ...(e.name.trim() && e.name.trim() !== savedNames.get(e.id) ? { name: e.name } : {}),
      ...(e.removedPositions?.length ? { removedPositions: e.removedPositions } : {}),
    })),
  }));
}

/** Renamed exercises may now be a different record (a personal copy of a catalog one): swap them in, without targets. */
export const applyRenamed = (days: RoutineDay[], renamed: Record<string, { id: string; name: string }>): RoutineDay[] =>
  days.map((d) => ({
    ...d,
    exercises: d.exercises.map((e) => (renamed[e.id] ? { ...e, ...renamed[e.id], targets: [] } : e)),
  }));
