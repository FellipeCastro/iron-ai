import { assignSet, type PlanDay, type SessionSet } from "./session";

// Edit of a finished workout as a whole: the page sends the sets the workout should end up with, and this compares
// them with the ones it has. Pure: the write is in lib/services/workout/session-save.ts.

/** Limits of a logged set, the same on the page and on the server. */
export const MAX_SET_WEIGHT_KG = 1000;
export const MAX_SET_REPS = 100;

/** A load as the column stores it (2 decimals), so equal loads compare equal. */
export const roundSetWeight = (kg: number) => Math.round(kg * 100) / 100;

export type KeptSet = { id: string; weight: number; reps: number };
/** `requestId`: UUID the page generated for this new set, resent when the save is retried. */
export type AddedSet = { requestId: string; exerciseId: string; weight: number; reps: number };

/** `baseSetIds`: every set the page showed when the edit began. A set in it and not in `kept` was removed. */
export type SessionEdit = { baseSetIds: string[]; kept: KeptSet[]; added: AddedSet[] };

export type CurrentSet = SessionSet & { id: string; weight: number; reps: number; supersedesId: string | null; requestId: string | null };

const sameLoad = (a: { weight: number; reps: number }, b: { weight: number; reps: number }) => a.weight === b.weight && a.reps === b.reps;

/** Whether the workout already is what the edit asks for: nothing was changed, or this same save already went through. */
export function isEditApplied(current: CurrentSet[], edit: SessionEdit) {
  return (
    current.length === edit.kept.length + edit.added.length &&
    edit.kept.every((k) => current.some((c) => (c.id === k.id || c.supersedesId === k.id) && sameLoad(c, k))) &&
    edit.added.every((a) => current.some((c) => c.requestId === a.requestId && c.exerciseId === a.exerciseId && sameLoad(c, a)))
  );
}

/** Whether the workout still has exactly the sets the page showed. */
export const isEditCurrent = (current: CurrentSet[], edit: SessionEdit) =>
  current.length === edit.baseSetIds.length && current.every((c) => edit.baseSetIds.includes(c.id));

/** What to write: sets to replace by a corrected one, sets to remove, and new sets with their position and "extra" flag. */
export function planSessionEdit(day: PlanDay | null, current: CurrentSet[], edit: SessionEdit) {
  const kept = new Map(edit.kept.map((k) => [k.id, k]));
  const replaced = current.flatMap((c) => {
    const k = kept.get(c.id);
    return k && !sameLoad(c, k) ? [k] : [];
  });
  const removed = current.filter((c) => !kept.has(c.id)).map((c) => c.id);
  const placed: SessionSet[] = current.filter((c) => kept.has(c.id));
  const added = edit.added.map((a) => {
    const row = { ...a, ...assignSet(day, placed, a.exerciseId) };
    placed.push(row);
    return row;
  });
  return { replaced, removed, added };
}
