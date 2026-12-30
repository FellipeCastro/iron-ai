import { addDays } from "./periods";

// What the dashboard tells: how the week is going, what was left behind and what stood out. Pure: dates are local "YYYY-MM-DD" keys.

export type WeekDay = { date: string; iso: number; done: boolean; planned: boolean; today: boolean; past: boolean };

/** Monday to Sunday of the week `today` is in. */
export function weekDays(trained: Iterable<string>, trainingDays: number[], today: string): WeekDay[] {
  const done = new Set(trained);
  const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    return { date, iso: i + 1, done: done.has(date), planned: trainingDays.includes(i + 1), today: date === today, past: date < today };
  });
}

/** A whole rotation can take more than a week, so a group only counts as left behind after this many days. */
export const NEGLECTED_DAYS = 10;

/** The muscle group of the routine that has gone longest without a set, when that is long enough to matter. */
export function neglectedGroup<Group extends string>(
  sessions: { date: string; exercises: { muscleGroup: Group }[] }[],
  routineGroups: Iterable<Group>,
  today: string,
): { group: Group; days: number } | null {
  const last = new Map<Group, string>();
  for (const s of sessions) for (const e of s.exercises) if (s.date > (last.get(e.muscleGroup) ?? "")) last.set(e.muscleGroup, s.date);
  let worst: { group: Group; days: number } | null = null;
  for (const group of new Set(routineGroups)) {
    const date = last.get(group);
    if (!date) continue; // Never trained: new in the routine, not left behind.
    const days = Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000);
    if (days >= NEGLECTED_DAYS && days > (worst?.days ?? 0)) worst = { group, days };
  }
  return worst;
}

/** Sets done per muscle group, most trained first. */
export function setsPerGroup<Group extends string>(sessions: { exercises: { muscleGroup: Group; sets: unknown[] }[] }[]) {
  const sets = new Map<Group, number>();
  for (const s of sessions) for (const e of s.exercises) sets.set(e.muscleGroup, (sets.get(e.muscleGroup) ?? 0) + e.sets.length);
  return [...sets].map(([group, count]) => ({ group, sets: count })).sort((a, b) => b.sets - a.sets);
}

/** At most `max` highlights: records first, keeping one place for an exercise that stopped improving. */
export function pickHighlights<Record, Stalled>(records: Record[], stalled: Stalled[], max = 3) {
  const kept = records.slice(0, max - Math.min(1, stalled.length));
  return { records: kept, stalled: stalled.slice(0, max - kept.length) };
}
