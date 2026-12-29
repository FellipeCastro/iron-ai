import { describe, expect, it } from "vitest";
import type { RoutineDay } from "@/lib/data/types";
import {
  applyRenamed,
  clampSets,
  isDirty,
  newExercise,
  nextFreeLetter,
  removeDayAndReletter,
  removeSet,
  removeSetEverywhere,
  resizeSets,
  routineSavePayload,
  searchExcluding,
  startingDays,
  withoutRemovals,
} from "@/lib/routine-editor";

const ex = (id: string, name: string, plannedSets = 3) => ({ id, name, muscleGroup: "peito" as const, plannedSets, targets: [] });
const day = (letter: RoutineDay["letter"], title: string, exercises: RoutineDay["exercises"] = []): RoutineDay => ({ letter, title, exercises });

describe("routine editor rules", () => {
  it("clampSets keeps 1 to 6", () => {
    expect([0, 1, 3, 6, 7, -2].map(clampSets)).toEqual([1, 1, 3, 6, 6, 1]);
  });

  it("nextFreeLetter takes the first gap, none when all five are used", () => {
    expect(nextFreeLetter([day("A", "x"), day("C", "y")])).toBe("B");
    expect(nextFreeLetter([])).toBe("A");
    expect(nextFreeLetter(["A", "B", "C", "D", "E"].map((l) => day(l as RoutineDay["letter"], l)))).toBeUndefined();
  });

  it("removing a day re-letters the rest in order, keeping titles", () => {
    const days = [day("A", "Push"), day("B", "Pull"), day("C", "Legs")];
    expect(removeDayAndReletter(days, "B").map((d) => [d.letter, d.title])).toEqual([
      ["A", "Push"],
      ["B", "Legs"],
    ]);
  });

  it("isDirty compares the whole state", () => {
    const days = [day("A", "Push", [ex("1", "Supino")])];
    expect(isDirty(days, structuredClone(days))).toBe(false);
    expect(isDirty(days, [day("A", "Push", [ex("1", "Supino", 4)])])).toBe(true);
  });

  it("a new user starts with an empty A, which is not a change to save or a state discarding can empty", () => {
    const start = startingDays([]);
    expect(start).toEqual([day("A", "Treino A")]);
    expect(isDirty(start, startingDays([]))).toBe(false);
    expect(isDirty([day("A", "Treino A", [ex("1", "Supino")])], startingDays([]))).toBe(true);
    const saved = [day("A", "Push")];
    expect(startingDays(saved)).toBe(saved);
  });

  it("searchExcluding leaves out the given ids", () => {
    const catalog = [
      { id: "1", name: "Supino reto", muscleGroup: "peito" as const },
      { id: "2", name: "Supino inclinado", muscleGroup: "peito" as const },
    ];
    expect(searchExcluding(catalog, new Set(["1"]), "supino").map((r) => r.id)).toEqual(["2"]);
  });

  it("the save payload only carries names the user changed", () => {
    const saved = [day("A", "Push", [ex("1", "Supino"), ex("2", "Crucifixo")])];
    const days = [day("A", "Push", [ex("1", "Supino"), ex("2", "Crucifixo máquina", 4), ex("3", "   ")])];
    expect(routineSavePayload(days, saved)).toEqual([
      {
        title: "Push",
        exercises: [
          { id: "1", plannedSets: 3 },
          { id: "2", plannedSets: 4, name: "Crucifixo máquina" },
          { id: "3", plannedSets: 3 },
        ],
      },
    ]);
  });

  it("applyRenamed swaps in the new record and clears its targets", () => {
    const withTargets = { ...ex("1", "Supino"), targets: [{ position: 1, weight: 50, reps: 10 }] };
    const days = [day("A", "Push", [withTargets, ex("2", "Crucifixo")])];
    const next = applyRenamed(days, { "1": { id: "9", name: "Supino meu" } });
    expect(next[0].exercises[0]).toEqual({ ...withTargets, id: "9", name: "Supino meu", targets: [] });
    expect(next[0].exercises[1]).toBe(days[0].exercises[1]);
  });

  it("removeSet drops that set, moves the later targets up and remembers the removal for the save", () => {
    const targets = [6, 7, 8].map((reps, i) => ({ position: i + 1, weight: 50, reps }));
    const once = removeSet({ ...ex("1", "Puxada"), targets }, 1);
    expect(once).toMatchObject({
      plannedSets: 2,
      targets: [
        { position: 1, reps: 6 },
        { position: 2, reps: 8 },
      ],
      removedPositions: [2],
    });
    expect(removeSet(once, 0).removedPositions).toEqual([2, 1]);
    const single = ex("2", "Rosca", 1);
    expect(removeSet(single, 0)).toBe(single);

    const days = [day("A", "Pull", [once])];
    expect(routineSavePayload(days, days)[0].exercises[0]).toEqual({ id: "1", plannedSets: 2, removedPositions: [2] });
    expect(withoutRemovals(days)[0].exercises[0]).not.toHaveProperty("removedPositions");
    expect(withoutRemovals(days)[0].exercises[0]).not.toHaveProperty("savedSets");
  });

  it("removing a slot added in this edit only changes the draft, a saved slot is still recorded", () => {
    const targets = [6, 7, 8].map((reps, i) => ({ position: i + 1, weight: 50, reps }));
    const grown = resizeSets({ ...ex("1", "Puxada"), targets }, 4);
    const newSlot = removeSet(grown, 3);
    expect(newSlot).toMatchObject({ plannedSets: 3, targets });
    expect(newSlot).not.toHaveProperty("removedPositions");
    expect(removeSet(grown, 1)).toMatchObject({ plannedSets: 3, savedSets: 2, removedPositions: [2] });
    // A row added in this edit has no saved slots at all.
    expect(removeSet(newExercise({ id: "2", name: "Remada", muscleGroup: "costas" }), 0)).not.toHaveProperty("removedPositions");
    // -1 then +1: the slot taken off the end comes back as new.
    expect(removeSet(resizeSets(resizeSets(ex("3", "Rosca"), 2), 3), 2)).not.toHaveProperty("removedPositions");
    // Bookkeeping alone is not a change.
    expect(isDirty([day("A", "Pull", [resizeSets(resizeSets(ex("3", "Rosca"), 4), 3)])], [day("A", "Pull", [ex("3", "Rosca")])])).toBe(false);
  });

  it("removeSetEverywhere renumbers every day with that exercise and shares one removal list, keeping each day's set count", () => {
    const targets = [6, 7, 8].map((reps, i) => ({ position: i + 1, weight: 50, reps }));
    const days = [day("A", "Pull", [{ ...ex("1", "Puxada"), targets }]), day("B", "Back", [ex("2", "Remada"), { ...ex("1", "Puxada", 4), targets }])];
    const once = removeSetEverywhere(days, "A", 0, 1);
    expect(once[0].exercises[0]).toMatchObject({ plannedSets: 2, removedPositions: [2] });
    expect(once[1].exercises[1]).toMatchObject({
      plannedSets: 4,
      removedPositions: [2],
      targets: [
        { position: 1, reps: 6 },
        { position: 2, reps: 8 },
      ],
    });
    expect(once[1].exercises[0]).toBe(days[1].exercises[0]);
    // A second removal, from the other day, extends the same list everywhere.
    const twice = removeSetEverywhere(once, "B", 1, 1);
    expect(twice.map((d) => d.exercises.find((e) => e.id === "1"))).toMatchObject([{ removedPositions: [2, 2] }, { plannedSets: 3, removedPositions: [2, 2] }]);
  });
});
