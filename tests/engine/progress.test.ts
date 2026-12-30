import { describe, expect, it } from "vitest";
import { periodProgress, progressRanges, weekStreak, type ProgressSession } from "@/lib/engine/progress";

const TODAY = "2026-12-29"; // Tuesday

const session = (date: string, calories: number, exercises: [id: string, weight: number, sets?: number, group?: string][] = []): ProgressSession => ({
  id: date,
  date,
  title: `Treino ${date}`,
  calories,
  exercises: exercises.map(([id, maxWeight, sets = 3, muscleGroup = "peito"]) => ({ id, name: id, muscleGroup, maxWeight, sets })),
});

describe("progressRanges", () => {
  it("covers the last 7 days, one by one, and the 7 before", () => {
    const { buckets, previous } = progressRanges("week", TODAY);
    expect(buckets).toHaveLength(7);
    expect(buckets[0]).toEqual({ from: "2026-12-23", to: "2026-12-24" });
    expect(buckets[6]).toEqual({ from: TODAY, to: "2026-12-30" });
    expect(previous).toEqual({ from: "2026-12-16", to: "2026-12-23" });
  });

  it.each([
    ["month", 4, "2026-12-02", "2026-11-04"],
    ["quarter", 13, "2026-09-30", "2026-07-01"],
  ] as const)("splits %s in %i blocks of 7 days ending today", (period, count, from, previousFrom) => {
    const { buckets, previous } = progressRanges(period, TODAY);
    expect(buckets).toHaveLength(count);
    expect(buckets[0].from).toBe(from);
    expect(buckets.at(-1)!.to).toBe("2026-12-30");
    expect(buckets.every((b, i) => i === 0 || b.from === buckets[i - 1].to)).toBe(true);
    expect(previous).toEqual({ from: previousFrom, to: from });
  });

  it("covers 12 calendar months, across the year change", () => {
    const { buckets, previous } = progressRanges("year", "2026-03-31");
    expect(buckets[0]).toEqual({ from: "2025-04-01", to: "2025-05-01" });
    expect(buckets[11]).toEqual({ from: "2026-03-01", to: "2026-04-01" });
    expect(previous).toEqual({ from: "2024-04-01", to: "2025-04-01" });
  });
});

describe("weekStreak", () => {
  it("counts weeks in a row, up to the current one", () => {
    expect(weekStreak(["2026-12-28", "2026-12-21", "2026-12-27", "2026-12-14"], TODAY)).toBe(3);
  });

  it("is not broken by a current week without workouts yet", () => {
    expect(weekStreak(["2026-12-27", "2026-12-15"], TODAY)).toBe(2);
  });

  it("stops at the first week without workouts", () => {
    expect(weekStreak(["2026-12-28", "2026-12-14"], TODAY)).toBe(1);
    expect(weekStreak(["2026-12-14"], TODAY)).toBe(0);
    expect(weekStreak([], TODAY)).toBe(0);
  });
});

describe("periodProgress", () => {
  it("sums each bucket and compares with the period before", () => {
    const p = periodProgress([session("2026-12-18", 100), session("2026-12-23", 90), session("2026-12-29", 60)], "week", TODAY);
    expect(p.buckets.map((b) => b.calories)).toEqual([90, 0, 0, 0, 0, 0, 60]);
    expect(p.calories).toEqual({ total: 150, change: 50 });
    expect(p.sessions).toEqual({ total: 2, change: 1 });
    expect(p.caloriesPerSession).toEqual({ value: 75, change: -25 });
    expect(p.best).toMatchObject({ date: "2026-12-23", calories: 90 });
  });

  it("has no comparison without an earlier period", () => {
    const p = periodProgress([session("2026-12-29", 60)], "week", TODAY);
    expect([p.calories.change, p.sessions.change, p.caloriesPerSession.change]).toEqual([null, null, null]);
  });

  it("is all zeros without workouts", () => {
    const p = periodProgress([], "month", TODAY);
    expect(p).toMatchObject({ calories: { total: 0, change: null }, muscles: [], best: null, load: { trend: [0, 0, 0, 0], gains: [], tracked: 0 } });
  });

  it("ranks muscle groups by sets, only inside the period", () => {
    const p = periodProgress(
      [session("2026-12-01", 1, [["a", 10, 50, "costas"]]), session("2026-12-28", 1, [["b", 10, 3, "peito"], ["c", 10, 4, "ombros"], ["d", 10, 3, "peito"]])],
      "week",
      TODAY,
    );
    expect(p.muscles).toEqual([
      { group: "peito", sets: 6 },
      { group: "ombros", sets: 4 },
    ]);
  });

  it("measures the load against the last workout before the period and carries it over days off", () => {
    const p = periodProgress([session("2026-12-10", 1, [["supino", 40]]), session("2026-12-24", 1, [["supino", 44]])], "week", TODAY);
    expect(p.load.trend).toEqual([0, 10, 10, 10, 10, 10, 10]);
    expect(p.load.gains).toEqual([{ id: "supino", name: "supino", from: 40, to: 44, percent: 10 }]);
  });

  it("averages exercises, starts a new one from its first workout and shows a drop", () => {
    const p = periodProgress(
      [session("2026-12-10", 1, [["supino", 40]]), session("2026-12-24", 1, [["remada", 50]]), session("2026-12-28", 1, [["supino", 36], ["remada", 50]])],
      "week",
      TODAY,
    );
    expect(p.load.trend).toEqual([0, 0, 0, 0, 0, -5, -5]);
    expect(p.load).toMatchObject({ gains: [], tracked: 2 });
  });

  it("leaves out bodyweight exercises and the ones not trained in the period", () => {
    const p = periodProgress([session("2026-11-01", 1, [["antigo", 40]]), session("2026-12-28", 1, [["barra fixa", 0]])], "week", TODAY);
    expect(p.load.tracked).toBe(0);
  });
});
