import { describe, expect, it } from "vitest";
import { isEditApplied, isEditCurrent, planSessionEdit, type CurrentSet, type SessionEdit } from "@/lib/engine/session-edit";
import type { PlanDay } from "@/lib/engine/session";

const row = (id: string, setPosition: number, over: Partial<CurrentSet> = {}): CurrentSet => ({
  id,
  exerciseId: "squat",
  setPosition,
  isExtra: false,
  weight: 80,
  reps: 8,
  supersedesId: null,
  requestId: null,
  ...over,
});
const keep = (id: string, weight = 80, reps = 8) => ({ id, weight, reps });
const add = (requestId: string, exerciseId = "squat") => ({ requestId, exerciseId, weight: 60, reps: 10 });

const current = [row("a", 1), row("b", 2), row("c", 3)];
const unchanged: SessionEdit = { baseSetIds: ["a", "b", "c"], kept: [keep("a"), keep("b"), keep("c")], added: [] };
/** Corrects "a", keeps "b", removes "c" and adds one set. */
const edit: SessionEdit = { baseSetIds: ["a", "b", "c"], kept: [keep("a", 90), keep("b")], added: [add("r1")] };
const afterEdit = [row("a2", 1, { weight: 90, supersedesId: "a" }), row("b", 2), row("d", 3, { weight: 60, reps: 10, requestId: "r1" })];

describe("isEditApplied", () => {
  it("is true when nothing was changed", () => {
    expect(isEditApplied(current, unchanged)).toBe(true);
  });

  it("is false before the save and true when the same save is replayed", () => {
    expect(isEditApplied(current, edit)).toBe(false);
    expect(isEditApplied(afterEdit, edit)).toBe(true);
  });

  it("is false once something else changed what the save left", () => {
    const [corrected, kept, added] = afterEdit;
    expect(isEditApplied([row("a3", 1, { weight: 95, supersedesId: "a2" }), kept, added], edit)).toBe(false);
    expect(isEditApplied([corrected, kept], edit)).toBe(false);
    expect(isEditApplied([...afterEdit, row("e", 4)], edit)).toBe(false);
  });

  it("matches an added set by request id, exercise and load", () => {
    const [corrected, kept, added] = afterEdit;
    for (const other of [{ requestId: "r2" }, { exerciseId: "bench" }, { reps: 9 }]) {
      expect(isEditApplied([corrected, kept, { ...added, ...other }], edit)).toBe(false);
    }
  });
});

describe("isEditCurrent", () => {
  it("compares the ids the page showed with the ones the workout has, in any order", () => {
    expect(isEditCurrent(current, edit)).toBe(true);
    expect(isEditCurrent([...current].reverse(), edit)).toBe(true);
  });

  it("is false for a stale baseline: a set added, removed or corrected meanwhile", () => {
    expect(isEditCurrent([...current, row("d", 4)], edit)).toBe(false);
    expect(isEditCurrent(current.slice(1), edit)).toBe(false);
    expect(isEditCurrent([row("a2", 1, { supersedesId: "a" }), ...current.slice(1)], edit)).toBe(false);
  });
});

describe("planSessionEdit", () => {
  it("plans nothing when nothing changed", () => {
    expect(planSessionEdit(null, current, unchanged)).toEqual({ replaced: [], removed: [], added: [] });
  });

  it("replaces only the sets with another load, removes the ones left out and adds the new ones", () => {
    expect(planSessionEdit(null, current, edit)).toEqual({
      replaced: [keep("a", 90)],
      removed: ["c"],
      added: [{ ...add("r1"), setPosition: 3, isExtra: false }],
    });
    expect(planSessionEdit(null, current, { ...unchanged, kept: [keep("a", 80, 9), keep("b"), keep("c")] }).replaced).toEqual([keep("a", 80, 9)]);
  });

  it("numbers new sets one after the other, per exercise, after the highest kept position", () => {
    const { added } = planSessionEdit(null, current, { ...unchanged, kept: [keep("c")], added: [add("r1"), add("r2", "bench"), add("r3")] });
    expect(added.map((a) => [a.requestId, a.setPosition])).toEqual([
      ["r1", 4],
      ["r2", 1],
      ["r3", 5],
    ]);
  });

  it("counts as extra what goes past the day's plan, with removed sets freeing their place", () => {
    const day: PlanDay = { id: "day", letter: "A", position: 0, exercises: [{ exerciseId: "squat", plannedSets: 3 }] };
    const { added } = planSessionEdit(day, current, { ...edit, added: [add("r1"), add("r2"), add("r3", "bench")] });
    expect(added.map((a) => a.isExtra)).toEqual([false, true, true]);
  });
});
