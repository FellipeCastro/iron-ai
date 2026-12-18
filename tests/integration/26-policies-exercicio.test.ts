import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, routineDays, routineExercises, routines, runAsBot, runAsUser, setEntries, setPositionRemovals, setTargets } from "@/db";
import { createExercise, createSession, createUser } from "./helpers/factories";

// O banco recusa gravar exercício personalizado de outra pessoa, mesmo que o código deixe de conferir.

async function scenario() {
  const user = await createUser();
  const other = await createUser();
  const [routine] = await db.insert(routines).values({ userId: user.id, version: 1 }).returning();
  const [day] = await db.insert(routineDays).values({ routineId: routine.id, letter: "A", position: 1 }).returning();
  const session = await createSession(user.id);
  return {
    user,
    day,
    session,
    catalog: await createExercise(),
    mine: await createExercise({ ownerUserId: user.id }),
    theirs: await createExercise({ ownerUserId: other.id }),
  };
}
type Scenario = Awaited<ReturnType<typeof scenario>>;

const writes: [string, (s: Scenario, exerciseId: string, order?: number) => Promise<unknown>][] = [
  ["routine_exercises", (s, exerciseId, order = 1) => db.insert(routineExercises).values({ dayId: s.day.id, exerciseId, order, plannedSets: 3 })],
  ["set_entries", (s, exerciseId) => db.insert(setEntries).values({ sessionId: s.session.id, exerciseId, setPosition: 1, weight: 10, reps: 8 })],
  ["set_targets", (s, exerciseId) => db.insert(setTargets).values({ userId: s.user.id, exerciseId, setPosition: 1, weight: 10, reps: 8 })],
  ["set_position_removals", (s, exerciseId) => db.insert(setPositionRemovals).values({ userId: s.user.id, exerciseId, position: 1 })],
];

/** A recusa do Postgres vem na causa do erro do Drizzle. */
const refusal = (err: unknown): string =>
  !err ? "gravou sem recusa" : `${(err as Error).message} ${(err as Error).cause ? refusal((err as Error).cause) : ""}`;

describe.each([
  ["site", runAsUser],
  ["bot", runAsBot],
])("exercício gravado pelo %s", (_label, runAs) => {
  it.each(writes)("quando é personalizado de outro usuário, então %s recusa", async (_table, write) => {
    const s = await scenario();
    const err = await runAs(s.user.id, async () => void (await write(s, s.theirs.id))).then(() => null, (e: unknown) => e);
    expect(refusal(err)).toMatch(/row-level security/);
  });

  it.each(writes)("quando é do catálogo ou do próprio usuário, então %s aceita", async (_table, write) => {
    const s = await scenario();
    await runAs(s.user.id, async () => void (await write(s, s.catalog.id)));
    await runAs(s.user.id, async () => void (await write(s, s.mine.id, 2)));
  });
});

it("quando troca o exercício de uma série própria pelo de outro usuário, então recusa", async () => {
  const s = await scenario();
  const [set] = await db.insert(setEntries).values({ sessionId: s.session.id, exerciseId: s.catalog.id, setPosition: 1, weight: 10, reps: 8 }).returning();
  const change = (exerciseId: string) => runAsUser(s.user.id, async () => void (await db.update(setEntries).set({ exerciseId }).where(and(eq(setEntries.id, set.id)))));

  expect(refusal(await change(s.theirs.id).then(() => null, (e: unknown) => e))).toMatch(/row-level security/);
  await change(s.mine.id);
});
