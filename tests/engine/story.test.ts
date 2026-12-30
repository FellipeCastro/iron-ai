import { describe, expect, it } from "vitest";
import { NEGLECTED_DAYS, neglectedGroup, pickHighlights, setsPerGroup, weekDays } from "@/lib/engine/story";

const TODAY = "2026-12-29"; // Tuesday
const SUNDAY = "2027-01-03";
const days = (trained: string[], today = TODAY) => weekDays(trained, [1, 2, 4], today);

describe("weekDays", () => {
  it("goes from Monday to Sunday, across the year change", () => {
    const week = days(["2026-12-28", "2026-12-20"]);
    expect(week.map((d) => d.date)).toEqual(["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", SUNDAY]);
    expect(week.map((d) => d.done)).toEqual([true, false, false, false, false, false, false]);
    expect(week.map((d) => d.planned)).toEqual([true, true, false, true, false, false, false]);
    expect(week[1]).toMatchObject({ today: true, past: false });
    expect(week[0]).toMatchObject({ today: false, past: true });
  });

  it("keeps Sunday in the week that ends on it", () => {
    expect(days([], SUNDAY)[6]).toMatchObject({ date: SUNDAY, today: true });
  });
});

describe("neglectedGroup", () => {
  const trained = (date: string, ...groups: string[]) => ({ date, exercises: groups.map((muscleGroup) => ({ muscleGroup })) });

  it("finds the group of the routine that waited longest", () => {
    const sessions = [trained("2026-12-28", "peito"), trained("2026-12-15", "costas"), trained("2026-12-10", "peito", "quadriceps"), trained("2026-11-01", "lombar")];
    expect(neglectedGroup(sessions, ["peito", "costas", "quadriceps"], TODAY)).toEqual({ group: "quadriceps", days: 19 });
  });

  it("only warns from the limit on, and never about a group not trained yet", () => {
    expect(NEGLECTED_DAYS).toBe(10);
    expect(neglectedGroup([trained("2026-12-19", "peito")], ["peito"], TODAY)).toEqual({ group: "peito", days: 10 });
    expect(neglectedGroup([trained("2026-12-20", "peito")], ["peito", "ombros"], TODAY)).toBeNull();
  });
});

describe("pickHighlights", () => {
  it("shows at most 3, with a place for an exercise that stalled", () => {
    expect(pickHighlights([1, 2, 3, 4], ["a", "b"])).toEqual({ records: [1, 2], stalled: ["a"] });
    expect(pickHighlights([1, 2, 3, 4], [])).toEqual({ records: [1, 2, 3], stalled: [] });
    expect(pickHighlights([1], ["a", "b", "c"])).toEqual({ records: [1], stalled: ["a", "b"] });
  });
});

describe("setsPerGroup", () => {
  it("adds the sets of every workout, most trained group first", () => {
    const workout = (...exercises: [string, number][]) => ({ exercises: exercises.map(([muscleGroup, n]) => ({ muscleGroup, sets: Array(n).fill(0) })) });
    expect(setsPerGroup([workout(["biceps", 3], ["costas", 3]), workout(["costas", 4])])).toEqual([{ group: "costas", sets: 7 }, { group: "biceps", sets: 3 }]);
    expect(setsPerGroup([])).toEqual([]);
  });
});
