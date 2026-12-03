import { describe, expect, it } from "vitest";
import { advance, computeTargets, hitTarget, nextTarget, renumberForRemovals, roundKg, targetChanges } from "@/lib/engine/progression";

const set = (setPosition: number, weight: number, reps: number, isExtra = false) => ({ setPosition, weight, reps, isExtra });

describe("nextTarget", () => {
  it("first set is the baseline: the target is what was done", () => {
    expect(nextTarget(null, { weight: 20, reps: 10 }, 2.5)).toEqual({ weight: 20, reps: 10 });
  });

  it("baseline at 12 reps stays at 12; hitting it next time jumps the load", () => {
    expect(nextTarget(null, { weight: 20, reps: 12 }, 2.5)).toEqual({ weight: 20, reps: 12 });
    expect(nextTarget({ weight: 20, reps: 12 }, { weight: 20, reps: 12 }, 2.5)).toEqual({ weight: 22.5, reps: 6 });
  });

  it("hit → +1 rep", () => {
    expect(nextTarget({ weight: 50, reps: 9 }, { weight: 50, reps: 9 }, 2.5)).toEqual({ weight: 50, reps: 10 });
  });

  it("hit at 12 → load + increment, reps 8", () => {
    expect(nextTarget({ weight: 50, reps: 12 }, { weight: 50, reps: 12 }, 2.5)).toEqual({ weight: 52.5, reps: 6 });
  });

  it("more reps than asked advances from what was done", () => {
    expect(nextTarget({ weight: 50, reps: 9 }, { weight: 50, reps: 12 }, 5)).toEqual({ weight: 55, reps: 6 });
  });

  it("missed reps keeps the target", () => {
    expect(nextTarget({ weight: 50, reps: 10 }, { weight: 50, reps: 8 }, 2.5)).toEqual({ weight: 50, reps: 10 });
  });

  it("lighter load keeps the target", () => {
    expect(nextTarget({ weight: 50, reps: 10 }, { weight: 45, reps: 12 }, 2.5)).toEqual({ weight: 50, reps: 10 });
  });

  it("heavier load with fewer reps rebases on the new load", () => {
    expect(nextTarget({ weight: 50, reps: 10 }, { weight: 55, reps: 8 }, 2.5)).toEqual({ weight: 55, reps: 9 });
  });
});

describe("helpers", () => {
  it("hitTarget", () => {
    expect(hitTarget({ weight: 20, reps: 10 }, { weight: 20, reps: 10 })).toBe(true);
    expect(hitTarget({ weight: 20, reps: 10 }, { weight: 20, reps: 9 })).toBe(false);
    expect(hitTarget({ weight: 20, reps: 10 }, { weight: 22.5, reps: 6 })).toBe(true);
  });

  it("roundKg keeps 0.25 precision", () => {
    expect(roundKg(21.3)).toBe(21.25);
    expect(advance({ weight: 10.1, reps: 12 }, 1.25)).toEqual({ weight: 11.25, reps: 6 });
  });
});

describe("computeTargets", () => {
  it("tracks each set position independently", () => {
    const t = computeTargets([set(1, 20, 10), set(2, 20, 9), set(3, 20, 8)], 2.5);
    expect(t.get(1)).toMatchObject({ weight: 20, reps: 10 });
    expect(t.get(2)).toMatchObject({ weight: 20, reps: 9 });
    expect(t.get(3)).toMatchObject({ weight: 20, reps: 8 });
  });

  it("ignores extra sets", () => {
    const t = computeTargets([set(1, 20, 10), set(2, 40, 12, true)], 2.5);
    expect(t.get(1)).toMatchObject({ weight: 20, reps: 10 });
    expect(t.has(2)).toBe(false);
  });

  it("a correction cascades into later targets", () => {
    // Session 1: 20×10 → baseline, target 20×10. Session 2: 20×11 beats it → target 20×12.
    const original = [set(1, 20, 10), set(1, 20, 11)];
    expect(computeTargets(original, 2.5).get(1)).toMatchObject({ weight: 20, reps: 12 });

    // The first set was actually 25 kg: the baseline becomes 25×10, and 20×11 later is a lighter (missed) set.
    const corrected = [set(1, 25, 10), set(1, 20, 11)];
    expect(computeTargets(corrected, 2.5).get(1)).toMatchObject({ weight: 25, reps: 10 });
  });

  it("points at the set that produced the target", () => {
    const log = [set(1, 20, 10), set(1, 20, 10)];
    expect(computeTargets(log, 2.5).get(1)!.source).toBe(log[1]);
  });
});

describe("targetChanges", () => {
  const s = (exerciseId: string, sessionId: string, setPosition: number, weight: number, reps: number, isExtra = false) => ({
    exerciseId,
    sessionId,
    ...set(setPosition, weight, reps, isExtra),
  });

  it("first session of an exercise: every position is new (before = null)", () => {
    expect(targetChanges([s("supino", "a", 1, 50, 10), s("supino", "a", 2, 50, 8)], "a", ["supino"], 2.5)).toEqual([
      { exerciseId: "supino", setPosition: 1, before: null, after: { weight: 50, reps: 10 } },
      { exerciseId: "supino", setPosition: 2, before: null, after: { weight: 50, reps: 8 } },
    ]);
  });

  it("lists only positions whose target moved", () => {
    const log = [s("supino", "a", 1, 50, 10), s("supino", "a", 2, 50, 10), s("supino", "b", 1, 50, 10), s("supino", "b", 2, 50, 8)];
    expect(targetChanges(log, "b", ["supino"], 2.5)).toEqual([
      { exerciseId: "supino", setPosition: 1, before: { weight: 50, reps: 10 }, after: { weight: 50, reps: 11 } },
    ]);
  });

  it("extra sets never change targets", () => {
    const log = [s("supino", "a", 1, 50, 10), s("supino", "b", 1, 80, 12, true)];
    expect(targetChanges(log, "b", ["supino"], 2.5)).toEqual([]);
  });

  it("compares against the whole log without the session, including later sessions", () => {
    const log = [s("supino", "a", 1, 50, 10), s("supino", "b", 1, 50, 10), s("supino", "c", 1, 50, 11)];
    expect(targetChanges(log, "b", ["supino"], 2.5)).toEqual([]);
  });

  it("follows the order of exerciseIds and skips exercises not listed", () => {
    const log = [s("supino", "a", 1, 50, 10), s("rosca", "a", 1, 10, 12), s("remada", "a", 1, 40, 10)];
    expect(targetChanges(log, "a", ["rosca", "supino"], 2.5).map((c) => c.exerciseId)).toEqual(["rosca", "supino"]);
  });
});

describe("renumberForRemovals", () => {
  const day = (d: number) => new Date(Date.UTC(2026, 0, d));
  const logged = (setPosition: number, reps: number, started: number, exerciseId = "puxada") => ({
    exerciseId,
    sessionStartedAt: day(started),
    setPosition,
    weight: 50,
    reps,
    isExtra: false,
  });
  const removal = (position: number, at: number, exerciseId = "puxada") => ({ exerciseId, position, at: day(at) });

  it("older sessions: the removed position stops counting and the later ones move up", () => {
    const log = [logged(1, 6, 1), logged(2, 7, 1), logged(3, 8, 1)];
    const t = computeTargets(renumberForRemovals(log, [removal(2, 5)]), 2.5);
    expect([...t].map(([p, x]) => [p, x.reps])).toEqual([
      [1, 6],
      [2, 8],
    ]);
  });

  it("sessions started after the removal already use the new numbering", () => {
    const log = [logged(2, 9, 6)];
    expect(renumberForRemovals(log, [removal(2, 5)])[0]).toBe(log[0]);
  });

  it("removals apply in order, each on the numbering left by the previous ones", () => {
    // Plan 1..4; remove the 2nd (4→3 sets), then the 2nd again (the original 3rd): only the 1st and the 4th stay.
    const log = [1, 2, 3, 4].map((p) => logged(p, 5 + p, 1));
    const out = renumberForRemovals(log, [removal(2, 5), removal(2, 6)]);
    expect(out.map((s) => [s.setPosition, s.isExtra])).toEqual([
      [1, false],
      [2, true],
      [3, true],
      [2, false],
    ]);
  });

  it("ignores other exercises' removals and extra sets, without rewriting the log", () => {
    const log = [logged(3, 8, 1), { ...logged(4, 8, 1), isExtra: true }];
    const snapshot = structuredClone(log);
    const out = renumberForRemovals(log, [removal(1, 5, "supino")]);
    expect(out[0]).toBe(log[0]);
    expect(out[1]).toBe(log[1]);
    expect(renumberForRemovals(log, [removal(2, 5)])[0].setPosition).toBe(2);
    expect(log).toEqual(snapshot);
  });
});
