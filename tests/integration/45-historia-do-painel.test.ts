import { describe, expect, it } from "vitest";
import { getDashboard } from "@/lib/data";
import { dateKey } from "@/lib/format";
import { saveRoutine } from "@/lib/services/routine";
import { createExercise, createSession, createSet, createSubscribedUser } from "./helpers/factories";
import { signIn } from "./helpers/mocks";

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

describe("painel: semana e grupo esquecido", () => {
  it("quando há treinos, então a semana e o grupo há mais tempo parado vêm só dos treinos da pessoa", async () => {
    const [{ user: a }, { user: b }] = await Promise.all([
      createSubscribedUser("active", { trainingDays: [1, 3, 5] }),
      createSubscribedUser("active", { trainingDays: [1, 3, 5] }),
    ]);
    const supino = await createExercise({ muscleGroup: "peito" });
    const agachamento = await createExercise({ muscleGroup: "quadriceps" });
    await saveRoutine(a.id, [{ title: "A", exercises: [supino, agachamento].map((e) => ({ exerciseId: e.id, plannedSets: 3 })) }]);

    const old = await createSession(a.id, { startedAt: daysAgo(15) });
    await createSet(old.id, agachamento.id, { weight: 60, reps: 8 });
    await createSet(old.id, supino.id, { weight: 40, reps: 8 });
    const today = await createSession(a.id, { startedAt: new Date(), endedAt: new Date() });
    await createSet(today.id, supino.id, { weight: 50, reps: 8 });
    // Another person trained legs today: it must not clear the warning.
    const other = await createSession(b.id, { startedAt: new Date(), endedAt: new Date() });
    await createSet(other.id, agachamento.id, { weight: 100, reps: 8 });

    signIn(a.clerkId);
    const { week, neglected, progress } = await getDashboard();

    expect(week).toMatchObject({ done: 1, planned: 3 });
    expect(week.days).toHaveLength(7);
    expect(week.days.filter((d) => d.done).map((d) => d.date)).toEqual([dateKey(new Date(), a.timezone)]);
    expect(week.days.filter((d) => d.planned).map((d) => d.iso)).toEqual([1, 3, 5]);
    expect(neglected).toEqual({ group: "quadriceps", days: 15 });

    expect(progress.periods.month.load.trend.at(-1)).toBe(12.5); // supino +25%, agachamento 0%
  });

  it("quando há treinos desta semana e de antes, então calorias e músculos da semana contam só os desta, e a lista traz os 3 mais recentes", async () => {
    const [{ user: a }, { user: b }] = await Promise.all([createSubscribedUser("active"), createSubscribedUser("active")]);
    const supino = await createExercise({ muscleGroup: "peito" });
    const remada = await createExercise({ muscleGroup: "costas" });

    const old = [];
    for (const days of [30, 20, 10]) {
      const session = await createSession(a.id, { startedAt: daysAgo(days) });
      await createSet(session.id, supino.id, { weight: 100, reps: 10 });
      old.push(session.id);
    }
    const today = await createSession(a.id, { startedAt: new Date(), endedAt: new Date() });
    await createSet(today.id, supino.id, { weight: 50, reps: 10 });
    await createSet(today.id, remada.id, { weight: 30, reps: 10 });
    await createSet(today.id, remada.id, { setPosition: 2, weight: 30, reps: 10 });
    const other = await createSession(b.id, { startedAt: new Date(), endedAt: new Date() });
    await createSet(other.id, supino.id, { weight: 200, reps: 10 });

    signIn(a.clerkId);
    const { week, recentSessions } = await getDashboard();

    expect(week.calories).toBeCloseTo((500 + 300 + 300) * 0.035);
    expect(week.muscles).toEqual([{ group: "costas", sets: 2 }, { group: "peito", sets: 1 }]);
    expect(recentSessions.map((s) => s.id)).toEqual([today.id, old[2], old[1]]);
  });
});
