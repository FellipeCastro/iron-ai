import { redirect } from "next/navigation";
import { runAsUser } from "@/db";
import { markOutage } from "@/lib/db-errors";
import { PROGRESS_PERIODS, periodProgress, weekStreak, type ProgressPeriod, type ProgressSession, type Range } from "@/lib/engine/progress";
import { isStagnant } from "@/lib/engine/stagnation";
import { neglectedGroup, setsPerGroup, weekDays } from "@/lib/engine/story";
import { dateKey, estimate1rm, estimateCalories, formatDate } from "@/lib/format";
import { CHECKOUT_URL } from "@/lib/routes";
import { loadCatalog } from "@/lib/services/routine";
import { currentAppUser, loadUserData } from "./load";
import type { ExercisePoint, ExerciseRef, ExerciseSummary, PersonalRecord, Routine, Settings, WorkoutSession } from "./types";

export type * from "./types";

// Read model for the (app) pages: view models derived from the signed-in user's data (./load.ts).

/** View-model source for every page except Settings: without a subscription, the user is sent straight to Checkout. */
async function load() {
  const data = await loadUserData();
  if (!data.settings.billing.hasAccess) redirect(CHECKOUT_URL);
  return { ...data, today: dateKey(data.now, data.timeZone) };
}

const addDays = (key: string, days: number) => new Date(Date.parse(key) + days * 86_400_000).toISOString().slice(0, 10);
const isoWeekday = (key: string) => ((new Date(key).getUTCDay() + 6) % 7) + 1;
const weekStart = (key: string) => addDays(key, 1 - isoWeekday(key));
const sessionKey = (s: WorkoutSession, timeZone: string) => dateKey(new Date(s.startedAt), timeZone);

function exercisePoints(sessions: WorkoutSession[], id: string): ExercisePoint[] {
  return sessions
    .flatMap((s) => {
      const ex = s.exercises.find((e) => e.id === id);
      if (!ex) return [];
      const maxWeight = Math.max(...ex.sets.map((x) => x.weight));
      return [
        {
          date: s.startedAt,
          maxWeight,
          maxWeightReps: Math.max(...ex.sets.filter((x) => x.weight === maxWeight).map((x) => x.reps)),
          bestE1rm: Math.max(...ex.sets.map((x) => estimate1rm(x.weight, x.reps))),
          calories: estimateCalories(ex.sets.reduce((sum, x) => sum + x.weight * x.reps, 0)),
          isPr: ex.sets.some((x) => x.isPr),
        },
      ];
    })
    .reverse();
}

function summarize(sessions: WorkoutSession[], ref: ExerciseRef, today: string, timeZone: string): ExerciseSummary {
  const points = exercisePoints(sessions, ref.id);
  const latest = points.at(-1)!;
  const cutoff = addDays(today, -30);
  const baseline = [...points].reverse().find((p) => dateKey(new Date(p.date), timeZone) <= cutoff) ?? points[0];
  const stagnant = isStagnant(
    sessions
      .filter((s) => s.exercises.some((e) => e.id === ref.id))
      .map((s) => ({ hasRecord: s.exercises.find((e) => e.id === ref.id)!.sets.some((x) => x.isPr) })),
  );

  return {
    ...ref,
    currentWeight: latest.maxWeight,
    weightChange30d: latest.maxWeight - baseline.maxWeight,
    trend: points.slice(-10).map((p) => p.maxWeight),
    trendReps: points.slice(-10).map((p) => p.maxWeightReps),
    stagnant,
    lastTrainedAt: latest.date,
  };
}

function trainedExercises(sessions: WorkoutSession[]): ExerciseRef[] {
  const seen = new Map<string, ExerciseRef>();
  for (const s of sessions) for (const e of s.exercises) if (!seen.has(e.id)) seen.set(e.id, { id: e.id, name: e.name, muscleGroup: e.muscleGroup });
  return [...seen.values()];
}

/** "ter, 23 dez" for a day, "02–08 dez" for a block of days, "dez" for a month; `label` is the short form under the chart. */
function bucketLabels({ from, to }: Range, period: ProgressPeriod) {
  const show = (key: string, options?: Intl.DateTimeFormatOptions) => formatDate(`${key}T12:00:00Z`, "UTC", options);
  if (period === "week") return { label: show(from, { weekday: "short" }), detail: show(from) };
  if (period === "year") return { label: show(from, { month: "short" }), detail: show(from, { month: "long", year: "numeric" }) };
  return { label: show(from), detail: `${show(from)} a ${show(addDays(to, -1))}` };
}

/** Numbers and charts of every period at once, so switching between them needs no request. */
function progressOf(sessions: WorkoutSession[], today: string, timeZone: string) {
  const list = sessions
    .map((s): ProgressSession<ExerciseRef["muscleGroup"]> => ({
      id: s.id,
      date: sessionKey(s, timeZone),
      title: s.title,
      calories: s.calories,
      exercises: s.exercises.map((e) => ({ id: e.id, name: e.name, muscleGroup: e.muscleGroup, maxWeight: Math.max(...e.sets.map((x) => x.weight)), sets: e.sets.length })),
    }))
    .reverse();
  const view = (period: ProgressPeriod) => {
    const { buckets, ...rest } = periodProgress(list, period, today);
    return { ...rest, buckets: buckets.map((b) => ({ calories: b.calories, sessions: b.sessions, ...bucketLabels(b, period) })) };
  };
  return {
    streak: weekStreak(list.map((s) => s.date), today),
    periods: Object.fromEntries(PROGRESS_PERIODS.map((p) => [p, view(p)])) as Record<ProgressPeriod, ReturnType<typeof view>>,
  };
}

export type Progress = ReturnType<typeof progressOf>;

export async function getDashboard() {
  const { now, timeZone, today, sessions, routine, nextLetter, settings } = await load();
  const thisWeek = weekStart(today);
  const keyed = sessions.map((s) => ({ s, key: sessionKey(s, timeZone) }));
  const week = keyed.filter(({ key }) => key >= thisWeek);

  const recentPrs: PersonalRecord[] = [];
  for (const s of sessions) {
    for (const e of s.exercises) {
      const pr = e.sets.filter((x) => x.isPr).sort((a, b) => b.weight - a.weight || b.reps - a.reps)[0];
      if (pr && !recentPrs.some((p) => p.id === e.id)) {
        recentPrs.push({ id: e.id, name: e.name, muscleGroup: e.muscleGroup, weight: pr.weight, reps: pr.reps, date: s.startedAt });
      }
    }
  }

  const planned = new Set(routine.flatMap((d) => d.exercises.map((e) => e.id)));
  const summaries = trainedExercises(sessions)
    .filter((e) => planned.has(e.id))
    .map((ref) => summarize(sessions, ref, today, timeZone));

  return {
    now: now.toISOString(),
    timeZone,
    nextDay: routine.find((d) => d.letter === nextLetter) ?? null,
    isTrainingDay: settings.trainingDays.includes(isoWeekday(today)),
    reminderTime: settings.reminderTime,
    telegram: settings.telegram,
    week: {
      done: week.length,
      planned: settings.trainingDays.length,
      calories: week.reduce((sum, { s }) => sum + s.calories, 0),
      muscles: setsPerGroup(week.map(({ s }) => s)),
      days: weekDays(week.map(({ key }) => key), settings.trainingDays, today),
    },
    neglected: neglectedGroup(
      keyed.map(({ s, key }) => ({ date: key, exercises: s.exercises })),
      routine.flatMap((d) => d.exercises.map((e) => e.muscleGroup)),
      today,
    ),
    progress: progressOf(sessions, today, timeZone),
    recentPrs: recentPrs.slice(0, 4),
    stagnant: summaries.filter((e) => e.stagnant),
    recentSessions: sessions.slice(0, 3),
  };
}

export async function getRoutine(): Promise<Routine> {
  const { routine, routineVersion, nextLetter } = await load();
  return { days: routine, nextLetter, version: routineVersion };
}

export async function getHistory() {
  const { timeZone, today, sessions } = await load();
  const trained = new Map(sessions.map((s) => [sessionKey(s, timeZone), s.letter]));
  const first = addDays(weekStart(today), -7 * 11);
  const weeks = Array.from({ length: 12 }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const key = addDays(first, w * 7 + d);
      return { key, letter: trained.get(key) ?? null, future: key > today };
    }),
  );
  const period = sessions.filter((s) => sessionKey(s, timeZone) >= first);
  const avgMinutes = period.length
    ? Math.round(period.reduce((sum, s) => sum + (Date.parse(s.endedAt) - Date.parse(s.startedAt)), 0) / period.length / 60_000)
    : 0;

  return {
    timeZone,
    sessions,
    weeks,
    stats: { total: period.length, perWeek: period.length / 12, avgMinutes },
  };
}

export async function getSession(id: string) {
  const { timeZone, sessions } = await load();
  const session = sessions.find((s) => s.id === id);
  return session ? { timeZone, session } : null;
}

export async function getExerciseSummaries() {
  const { timeZone, today, sessions } = await load();
  return {
    timeZone,
    exercises: trainedExercises(sessions).map((ref) => summarize(sessions, ref, today, timeZone)),
  };
}

export async function getExerciseDetail(id: string) {
  const { now, timeZone, today, sessions, routine } = await load();
  const ref = trainedExercises(sessions).find((e) => e.id === id);
  if (!ref) return null;

  const points = exercisePoints(sessions, id);
  const allSets = sessions.flatMap((s) => s.exercises.filter((e) => e.id === id).flatMap((e) => e.sets.map((x) => ({ ...x, date: s.startedAt }))));
  const record = allSets.reduce((a, b) => (b.weight > a.weight || (b.weight === a.weight && b.reps > a.reps) ? b : a));
  const planned = routine.flatMap((d) => d.exercises.map((e) => ({ ...e, letter: d.letter }))).find((e) => e.id === id);

  return {
    now: now.getTime(),
    timeZone,
    exercise: ref,
    summary: summarize(sessions, ref, today, timeZone),
    points,
    record,
    targets: planned?.targets ?? [],
    dayLetter: planned?.letter ?? null,
    recent: sessions
      .filter((s) => s.exercises.some((e) => e.id === id))
      .slice(0, 6)
      .map((s) => ({ id: s.id, date: s.startedAt, sets: s.exercises.find((e) => e.id === id)!.sets })),
  };
}

/** Not gated: this is where a user without access subscribes. */
export async function getSettings(): Promise<Settings> {
  return (await loadUserData()).settings;
}

export async function getCatalog(): Promise<ExerciseRef[]> {
  const user = await currentAppUser();
  const catalog = await markOutage(() => runAsUser(user.id, () => loadCatalog(user.id)));
  return catalog.map((e) => ({ id: e.id, name: e.name, muscleGroup: e.muscleGroup }));
}
