import { describe, expect, it } from "vitest";
import { getDashboard } from "@/lib/data";
import { createExercise, createSession, createSet, createSubscribedUser } from "./helpers/factories";
import { signIn } from "./helpers/mocks";

const DAY = 86_400_000;
const daysAgo = (days: number) => new Date(Date.now() - days * DAY);

describe("painel: progresso por período", () => {
  it("quando o usuário tem treinos, então cada período soma só os dele, sem séries anuladas nem treino aberto", async () => {
    const [{ user: a }, { user: b }] = await Promise.all([createSubscribedUser("active"), createSubscribedUser("active")]);
    const supino = await createExercise({ muscleGroup: "peito" });
    const remada = await createExercise({ muscleGroup: "costas" });

    const old = await createSession(a.id, { startedAt: daysAgo(20) });
    await createSet(old.id, supino.id, { weight: 40, reps: 10 });
    const recent = await createSession(a.id, { startedAt: daysAgo(2) });
    await createSet(recent.id, supino.id, { weight: 50, reps: 10 });
    await createSet(recent.id, remada.id, { weight: 30, reps: 10 });
    await createSet(recent.id, supino.id, { setPosition: 2, weight: 500, reps: 10, voidedAt: new Date() });
    const open = await createSession(a.id, { startedAt: new Date(), open: true });
    await createSet(open.id, supino.id, { weight: 999, reps: 10 });
    const other = await createSession(b.id, { startedAt: daysAgo(2) });
    await createSet(other.id, supino.id, { weight: 200, reps: 10 });

    signIn(a.clerkId);
    const { progress } = await getDashboard();
    const { week, month, year } = progress.periods;

    expect(week.sessions.total).toBe(1);
    expect(week.calories.total).toBeCloseTo((500 + 300) * 0.035);
    expect(week.best?.id).toBe(recent.id);
    expect(week.muscles).toEqual(expect.arrayContaining([{ group: "peito", sets: 1 }, { group: "costas", sets: 1 }]));
    expect(week.load.gains).toEqual([{ id: supino.id, name: supino.name, from: 40, to: 50, percent: 25 }]);
    expect(month.sessions.total).toBe(2);
    expect(month.calories.total).toBeCloseTo((400 + 500 + 300) * 0.035);
    expect(year.buckets).toHaveLength(12);
    expect(progress.streak).toBeGreaterThanOrEqual(1);
  });

  it("quando o usuário ainda não treinou, então o progresso vem zerado", async () => {
    const { user } = await createSubscribedUser("active");
    signIn(user.clerkId);

    const { progress } = await getDashboard();

    expect(progress.streak).toBe(0);
    expect(progress.periods.month).toMatchObject({ calories: { total: 0, change: null }, sessions: { total: 0 }, muscles: [], best: null });
  });
});
