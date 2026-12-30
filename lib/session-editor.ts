import type { ExerciseRef, SessionExercise } from "@/lib/data/types";
import { MAX_SET_REPS, MAX_SET_WEIGHT_KG, roundSetWeight } from "@/lib/engine/session-edit";

// Pure state transformations of the finished-workout editor (components/app/session-editor.tsx). No React here.

/** One set in the draft, with the fields as typed. `saved` is absent on a set added in this edit; `key` is then its request id. */
export type DraftSet = { key: string; reps: string; weight: string; saved?: { position: number; isPr: boolean } };
export type DraftExercise = ExerciseRef & { isExtra: boolean; sets: DraftSet[] };

/** The draft of a workout with no changes yet. */
export const startingDraft = (exercises: SessionExercise[]): DraftExercise[] =>
  exercises.map((e) => ({
    id: e.id,
    name: e.name,
    muscleGroup: e.muscleGroup,
    isExtra: e.sets[0]?.isExtra ?? false,
    sets: e.sets.map((s) => ({ key: s.id, reps: String(s.reps), weight: String(s.weight).replace(".", ","), saved: { position: s.position, isPr: s.isPr } })),
  }));

const parseReps = (text: string) => (text.trim() === "" ? NaN : Number(text));
/** Empty = bodyweight (0 kg). */
const parseWeight = (text: string) => Number(text.trim().replace(",", "."));

export const isValidReps = (text: string) => {
  const reps = parseReps(text);
  return Number.isInteger(reps) && reps >= 1 && reps <= MAX_SET_REPS;
};
export const isValidWeight = (text: string) => {
  const weight = parseWeight(text);
  return weight >= 0 && weight <= MAX_SET_WEIGHT_KG;
};
export const isValidDraft = (draft: DraftExercise[]) => draft.every((e) => e.sets.every((s) => isValidReps(s.reps) && isValidWeight(s.weight)));

/** An exercise added in this edit, with one set to fill in. `key` is a new UUID. */
export const newDraftExercise = (ref: ExerciseRef, key: string): DraftExercise => ({ ...ref, isExtra: false, sets: [{ key, reps: "", weight: "" }] });

/** Changes the number of sets from the end: a new set repeats the last one. Keeps at least one set. */
export function resizeDraftSets(e: DraftExercise, count: number, newKey: () => string): DraftExercise {
  if (count < 1) return e;
  const sets = e.sets.slice(0, count);
  while (sets.length < count) sets.push({ key: newKey(), reps: sets.at(-1)?.reps ?? "", weight: sets.at(-1)?.weight ?? "" });
  return { ...e, sets };
}

/** Number shown for each set: a saved one keeps its own, and new ones follow the highest, as the server will number them. */
export function draftPositions(sets: DraftSet[]) {
  let last = Math.max(0, ...sets.map((s) => s.saved?.position ?? 0));
  return sets.map((s) => s.saved?.position ?? ++last);
}

/** The sets the workout should end up with, as saveSessionAction takes them. */
export function draftSets(draft: DraftExercise[]) {
  const load = (s: DraftSet) => ({ weight: parseWeight(s.weight), reps: parseReps(s.reps) });
  return {
    kept: draft.flatMap((e) => e.sets.filter((s) => s.saved).map((s) => ({ id: s.key, ...load(s) }))),
    added: draft.flatMap((e) => e.sets.filter((s) => !s.saved).map((s) => ({ requestId: s.key, exerciseId: e.id, ...load(s) }))),
  };
}

/** Compares the values as the server stores them, not the text: "45,0" and "45,001" are still 45. */
export const isDraftDirty = (draft: DraftExercise[], start: DraftExercise[]) => {
  const stored = (all: DraftExercise[]) => JSON.stringify(draftSets(all), (key, value) => (key === "weight" ? roundSetWeight(value) : value));
  return stored(draft) !== stored(start);
};

const setKeys = (exercises: DraftExercise[]) => exercises.flatMap((e) => e.sets.map((s) => s.key)).join();

/**
 * What to do with the draft when the page brings the workout again (`latest`). With other sets than the ones the draft
 * started from, it restarts if there is nothing to lose (no changes, or they were just saved); otherwise it is a conflict.
 */
export function draftSync({ draft, start, latest, saved }: { draft: DraftExercise[]; start: DraftExercise[]; latest: DraftExercise[]; saved: boolean }): "keep" | "restart" | "conflict" {
  if (setKeys(latest) === setKeys(start)) return "keep";
  return saved || !isDraftDirty(draft, start) ? "restart" : "conflict";
}
