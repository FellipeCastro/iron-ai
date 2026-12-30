import { describe, expect, it } from "vitest";
import type { SessionExercise } from "@/lib/data/types";
import { draftPositions, draftSets, isDraftDirty, isValidDraft, newDraftExercise, resizeDraftSets, startingDraft } from "@/lib/session-editor";

const set = (id: string, position: number, weight = 45) => ({ id, position, weight, reps: 6, isExtra: false, isPr: false, corrected: false });
const workout: SessionExercise[] = [{ id: "ex", name: "Agachamento", muscleGroup: "quadriceps", sets: [set("a", 1), set("b", 2, 47.5)] }];
const start = startingDraft(workout);
const edit = (change: { reps?: string; weight?: string }) => [{ ...start[0], sets: [{ ...start[0].sets[0], ...change }, start[0].sets[1]] }];

describe("finished-workout editor rules", () => {
  it("is dirty by value, not by text", () => {
    expect(start[0].sets[1].weight).toBe("47,5");
    expect(isDraftDirty(start, start)).toBe(false);
    expect(isDraftDirty(edit({ weight: "45,0" }), start)).toBe(false);
    expect(isDraftDirty(edit({ weight: "46" }), start)).toBe(true);
    expect(isDraftDirty(edit({ reps: "" }), start)).toBe(true);
    expect(isDraftDirty([], start)).toBe(true);
  });

  it("requires valid reps; an empty load is bodyweight", () => {
    expect(isValidDraft(edit({ weight: "" }))).toBe(true);
    for (const reps of ["", "0", "101", "1,5", "x"]) expect(isValidDraft(edit({ reps }))).toBe(false);
    for (const weight of ["-1", "1001", "x"]) expect(isValidDraft(edit({ weight }))).toBe(false);
  });

  it("+ repeats the last set, - takes it off, and one set always stays", () => {
    const more = resizeDraftSets(start[0], 3, () => "new");
    expect(more.sets[2]).toEqual({ key: "new", reps: "6", weight: "47,5" });
    expect(resizeDraftSets(more, 2, () => "x")).toEqual(start[0]);
    expect(resizeDraftSets(start[0], 0, () => "x")).toBe(start[0]);
  });

  it("numbers new sets after the highest saved one, keeping the gap of a removed set", () => {
    const [, b] = start[0].sets;
    expect(draftPositions([b, { key: "n1", reps: "", weight: "" }, { key: "n2", reps: "", weight: "" }])).toEqual([2, 3, 4]);
  });

  it("splits the sets into kept and added", () => {
    const added = newDraftExercise({ id: "other", name: "Leg press", muscleGroup: "quadriceps" }, "key");
    added.sets[0].reps = "10";
    expect(draftSets([...start, added])).toEqual({
      kept: [
        { id: "a", weight: 45, reps: 6 },
        { id: "b", weight: 47.5, reps: 6 },
      ],
      added: [{ requestId: "key", exerciseId: "other", weight: 0, reps: 10 }],
    });
  });
});
