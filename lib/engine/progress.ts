import { addDays } from "./periods";

// Numbers behind "Seu progresso" on the dashboard. Pure: dates are local "YYYY-MM-DD" keys, ranges are [from, to).

export const PROGRESS_PERIODS = ["week", "month", "quarter", "year"] as const;
export type ProgressPeriod = (typeof PROGRESS_PERIODS)[number];

export type ProgressSession<Group extends string = string> = {
  id: string;
  date: string;
  title: string;
  calories: number;
  exercises: { id: string; name: string; muscleGroup: Group; maxWeight: number; sets: number }[];
};

export type Range = { from: string; to: string };

const monthStart = (date: string, offset: number) => {
  const [y, m] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + offset, 1)).toISOString().slice(0, 10);
};

/**
 * The bars of a period, oldest first, and the equally long period before it. "week" is the last 7 days, one by one;
 * "month" and "quarter" are the last 4 and 13 blocks of 7 days ending today; "year" is the last 12 calendar months.
 */
export function progressRanges(period: ProgressPeriod, today: string): { buckets: Range[]; previous: Range } {
  if (period === "year") {
    const buckets = Array.from({ length: 12 }, (_, i) => ({ from: monthStart(today, i - 11), to: monthStart(today, i - 10) }));
    return { buckets, previous: { from: monthStart(today, -23), to: buckets[0].from } };
  }
  const [count, days] = { week: [7, 1], month: [4, 7], quarter: [13, 7] }[period];
  const end = addDays(today, 1);
  const buckets = Array.from({ length: count }, (_, i) => ({ from: addDays(end, (i - count) * days), to: addDays(end, (i + 1 - count) * days) }));
  return { buckets, previous: { from: addDays(buckets[0].from, -count * days), to: buckets[0].from } };
}

/** Percent change, or null when there is nothing to compare with. */
export const percentChange = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);

/**
 * Weeks in a row with at least one workout, Monday to Sunday. The current week only counts once trained, and does not
 * break the streak before that.
 */
export function weekStreak(dates: Iterable<string>, today: string) {
  const mondayOf = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
  const weeks = new Set([...dates].map(mondayOf));
  let week = mondayOf(today);
  let streak = weeks.has(week) ? 1 : 0;
  while (weeks.has((week = addDays(week, -7)))) streak++;
  return streak;
}

/**
 * How the load of each exercise moved: its top weight at the end of each bucket against the starting one (the last
 * workout before the period or, for a new exercise, its first one in it), averaged over the exercises trained in the
 * period. Exercises without weight are left out: they have no load to compare.
 */
function loadProgress(sessions: ProgressSession[], buckets: Range[]) {
  const from = buckets[0].from;
  const to = buckets.at(-1)!.to;
  const byExercise = new Map<string, { id: string; name: string; points: { date: string; weight: number }[] }>();
  for (const s of sessions) {
    if (s.date >= to) continue;
    for (const e of s.exercises) {
      const entry = byExercise.get(e.id) ?? { id: e.id, name: e.name, points: [] };
      entry.points.push({ date: s.date, weight: e.maxWeight });
      byExercise.set(e.id, entry);
    }
  }

  const tracked = [...byExercise.values()].flatMap(({ id, name, points }) => {
    if (points.at(-1)!.date < from) return [];
    const start = (points.findLast((p) => p.date < from) ?? points[0]).weight;
    return start > 0 ? [{ id, name, points, start, end: points.at(-1)!.weight }] : [];
  });

  const trend = buckets.map(({ to: end }) => {
    if (tracked.length === 0) return 0;
    const ratios = tracked.map((e) => (e.points.findLast((p) => p.date < end)?.weight ?? e.start) / e.start);
    return Math.round((ratios.reduce((a, b) => a + b, 0) / ratios.length - 1) * 1000) / 10;
  });
  const gains = tracked
    .filter((e) => e.end > e.start)
    .sort((a, b) => b.end / b.start - a.end / a.start || a.name.localeCompare(b.name))
    .map(({ id, name, start, end }) => ({ id, name, from: start, to: end, percent: Math.round((end / start - 1) * 100) }));
  return { trend, gains, tracked: tracked.length };
}

/** Everything the dashboard shows for one period. `sessions` go from oldest to newest. */
export function periodProgress<Group extends string>(sessions: ProgressSession<Group>[], period: ProgressPeriod, today: string) {
  const { buckets, previous } = progressRanges(period, today);
  const within = ({ from, to }: Range) => sessions.filter((s) => s.date >= from && s.date < to);
  const total = (list: ProgressSession[]) => list.reduce((sum, s) => sum + s.calories, 0);
  const average = (list: ProgressSession[]) => (list.length ? total(list) / list.length : 0);

  const current = within({ from: buckets[0].from, to: buckets.at(-1)!.to });
  const before = within(previous);

  const sets = new Map<Group, number>();
  for (const s of current) for (const e of s.exercises) sets.set(e.muscleGroup, (sets.get(e.muscleGroup) ?? 0) + e.sets);

  const best = current.reduce<ProgressSession<Group> | null>((a, b) => (!a || b.calories > a.calories ? b : a), null);

  return {
    buckets: buckets.map((range) => {
      const list = within(range);
      return { ...range, calories: total(list), sessions: list.length };
    }),
    calories: { total: total(current), change: percentChange(total(current), total(before)) },
    sessions: { total: current.length, change: before.length ? current.length - before.length : null },
    caloriesPerSession: { value: average(current), change: current.length ? percentChange(average(current), average(before)) : null },
    muscles: [...sets].map(([group, count]) => ({ group, sets: count })).sort((a, b) => b.sets - a.sets),
    best: best && { id: best.id, title: best.title, date: best.date, calories: best.calories },
    load: loadProgress(sessions, buckets),
  };
}
