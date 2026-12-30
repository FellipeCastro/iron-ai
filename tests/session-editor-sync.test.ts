import { describe, expect, it } from "vitest";
import type { RoutineDay, SessionExercise } from "@/lib/data/types";
import { removeSetEverywhere, resizeSets, routineSavePayload } from "@/lib/routine-editor";
import { draftSync, isDraftDirty, isValidDraft, startingDraft, type DraftExercise } from "@/lib/session-editor";

const workout = (...ids: string[]): SessionExercise[] => [
  { id: "ex", name: "Agachamento", muscleGroup: "quadriceps", sets: ids.map((id, i) => ({ id, position: i + 1, weight: 80, reps: 8, isExtra: false, isPr: false, corrected: false })) },
];
const start = startingDraft(workout("a", "b"));
const withWeight = (weight: string): DraftExercise[] => [{ ...start[0], sets: [{ ...start[0].sets[0], weight }, start[0].sets[1]] }];

describe("load compared as the server stores it", () => {
  it("is not dirty when the server would round it to the same value", () => {
    expect(isDraftDirty(withWeight("80,001"), start)).toBe(false);
    expect(isDraftDirty(withWeight("80,01"), start)).toBe(true);
  });

  it("still validates what was typed, before rounding", () => {
    expect(isValidDraft(withWeight("1000"))).toBe(true);
    expect(isValidDraft(withWeight("1000,001"))).toBe(false);
    expect(isValidDraft(withWeight("-0,001"))).toBe(false);
  });
});

describe("draft when the page brings the workout again", () => {
  const dirty = withWeight("90");
  const same = startingDraft(workout("a", "b"));
  const changed = startingDraft(workout("a2", "b"));

  it("keeps the draft while the sets are the ones it started from", () => {
    expect(draftSync({ draft: dirty, start, latest: same, saved: false })).toBe("keep");
    expect(draftSync({ draft: dirty, start, latest: same, saved: true })).toBe("keep");
  });

  it("restarts when there is nothing to lose: no changes, or they were just saved", () => {
    expect(draftSync({ draft: start, start, latest: changed, saved: false })).toBe("restart");
    expect(draftSync({ draft: dirty, start, latest: changed, saved: true })).toBe("restart");
  });

  it("is a conflict when the sets changed elsewhere and there are unsaved changes", () => {
    expect(draftSync({ draft: dirty, start, latest: changed, saved: false })).toBe("conflict");
  });
});

describe("one set less in a routine day", () => {
  it("only lowers that day's count; deleting a set still reaches every day", () => {
    const targets = [1, 2, 3].map((position) => ({ position, weight: 50, reps: 8 }));
    const day = (letter: RoutineDay["letter"]): RoutineDay => ({ letter, title: letter, exercises: [{ id: "ex", name: "Puxada", muscleGroup: "costas", plannedSets: 3, targets }] });
    const days = [day("A"), day("B")];

    const fewer = [{ ...days[0], exercises: [resizeSets(days[0].exercises[0], 2)] }, days[1]];
    expect(routineSavePayload(fewer, days).map((d) => d.exercises)).toEqual([[{ id: "ex", plannedSets: 2 }], [{ id: "ex", plannedSets: 3 }]]);
    expect(fewer.map((d) => d.exercises[0].targets)).toEqual([targets, targets]);

    expect(removeSetEverywhere(days, "A", 0, 2)[1].exercises[0].targets).toHaveLength(2);
  });
});
