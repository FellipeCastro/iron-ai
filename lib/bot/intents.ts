import type { Intent, LogSetsIntent, ReplaceSetsIntent } from "@/lib/ai/schemas";
import { chosenLetter, pool, saveState, type Ctx } from "@/lib/bot/context";
import type { Out } from "@/lib/bot/deliver";
import { durationPrompt } from "@/lib/bot/duration";
import { proposeRoutine } from "@/lib/bot/onboarding";
import { matchExercise } from "@/lib/engine/match";
import { findDayByQuery, remainingSets } from "@/lib/engine/session";
import { loadDay } from "@/lib/services/routine";
import * as reports from "@/lib/services/reports";
import {
  applyCorrection,
  closeSession,
  correctSet,
  deleteSet,
  exerciseSets,
  findOpenSession,
  loadLog,
  logSets,
  rewriteExerciseSets,
  unsentSummary,
  updateAlreadyLogged,
  type ClosedSession,
} from "@/lib/services/workout";
import { confirmKeyboard, pickKeyboard } from "@/lib/telegram/keyboards";
import * as render from "@/lib/telegram/render";
import { newPendingId, withPrompt } from "@/lib/telegram/state";

// What the bot does with an Intent once the model has parsed the message: resolve exercise names (asking the user
// when ambiguous), ask for confirmation when the parse was unsure about a write, then apply it and build the replies.

/** Writes parsed with less confidence than this ask for confirmation first. */
export const CONFIRM_BELOW = 0.7;

const isWrite = (intent: Intent) =>
  intent.type === "log_sets" || intent.type === "correct_set" || intent.type === "delete_set" || intent.type === "replace_sets";

/** Exercise names in the intent that must be mapped to catalog ids, keyed by slot. */
function slots(intent: Intent): [string, string][] {
  switch (intent.type) {
    case "log_sets":
      return intent.groups.map((g, i) => [`g${i}`, g.exercise]);
    case "correct_set":
    case "delete_set":
    case "replace_sets":
      return intent.exercise ? [["x", intent.exercise]] : [];
    case "ask_report":
      return intent.scope === "exercise" && intent.exercise ? [["x", intent.exercise]] : [];
    default:
      return [];
  }
}

/**
 * Resolves exercise names (asking the user to pick when ambiguous), asks for confirmation when the parse
 * was unsure about a write, then applies the intent. `overrides` carries ids already chosen via buttons.
 */
export async function execute(ctx: Ctx, intent: Intent, overrides: Record<string, string>, confidence: number, confirmed: boolean): Promise<Out[]> {
  const resolved = { ...overrides };
  for (const [slot, query] of slots(intent)) {
    if (resolved[slot]) continue;
    const result = matchExercise(query, await pool(ctx));
    if (result.match) {
      resolved[slot] = result.match.id;
    } else if (result.candidates.length) {
      const id = newPendingId();
      const candidates = result.candidates.map((c) => ({ id: c.id, name: c.name }));
      const out = { text: render.pickExercise(query), keyboard: pickKeyboard(id, candidates) };
      await saveState(ctx, { pending: withPrompt({ kind: "pick" as const, id, intent, overrides, slot, candidates, confidence }, out) });
      return [out];
    } else {
      return [{ text: render.unknownExercise(query) }];
    }
  }

  // A message with only numbers, sent right after the last planned set of an exercise, could belong to the
  // next exercise: ask instead of guessing (the answer replaces the missing confirmation).
  if (intent.type === "log_sets") {
    for (const [i, g] of intent.groups.entries()) {
      const slot = `g${i}`;
      // A set number ("3ª série") already says which exercise it continues: settleNumberedSets handles it.
      if (g.exercise_named || g.set_number !== null || slot in overrides) continue;
      const fork = await exerciseFork(ctx, resolved[slot]);
      if (!fork) continue;
      const id = newPendingId();
      const candidates = [fork.next, fork.current];
      const out = {
        text: render.askWhichExercise(fork.current.name, fork.next.name),
        keyboard: pickKeyboard(id, [{ name: `${fork.next.name} · 1ª série` }, { name: `${fork.current.name} · série extra` }]),
      };
      // Only explicit choices are kept: groups resolved automatically must be re-checked for their own fork.
      await saveState(ctx, { pending: withPrompt({ kind: "pick" as const, id, intent, overrides, slot, candidates, confidence }, out) });
      return [out];
    }
  }

  // "3 séries" for an exercise that already has sets in this workout: three more, or three in total? Asking is cheap;
  // guessing wrong duplicates the whole exercise. The answer replaces the missing confirmation.
  if (intent.type === "log_sets" && !confirmed) {
    const choice = await addOrTotal(ctx, intent, resolved);
    if (choice) return [choice];
  }

  if (isWrite(intent) && !confirmed && confidence < CONFIRM_BELOW) {
    const id = newPendingId();
    const out = { text: await confirmText(ctx, intent, resolved), keyboard: confirmKeyboard(id, intent.type === "delete_set" ? "Apagar" : "Confirmar") };
    await saveState(ctx, { pending: withPrompt({ kind: "confirm" as const, id, intent, overrides: resolved }, out) });
    return [out];
  }

  return apply(ctx, intent, resolved);
}

/**
 * Set only when the exercise in progress has all its planned sets done and another one of the day is still
 * pending: the two things a nameless "11x20kg" can mean.
 */
async function exerciseFork(ctx: Ctx, exerciseId: string | undefined) {
  const open = await findOpenSession(ctx.user.id);
  if (!open?.dayId || !exerciseId) return null;
  const [day, sets] = await Promise.all([loadDay(open.dayId), loadLog(ctx.user.id, { sessionId: open.id })]);
  const last = sets.at(-1);
  if (!day || !last || last.exerciseId !== exerciseId) return null;
  const missing = remainingSets(day, sets);
  const upcoming = missing[0];
  if (!upcoming || missing.some((r) => r.exerciseId === exerciseId)) return null;
  const next = day.exercises.find((e) => e.exerciseId === upcoming.exerciseId);
  return next ? { current: { id: exerciseId, name: last.exerciseName }, next: { id: next.exerciseId, name: next.name } } : null;
}

/** The "more or total?" question, when the single group of a log repeats an exercise already started in this workout. */
async function addOrTotal(ctx: Ctx, intent: LogSetsIntent, ids: Record<string, string>): Promise<Out | null> {
  const [g] = intent.groups;
  if (intent.groups.length !== 1 || g.sets < 2 || !ids.g0) return null;
  // A retried update that already wrote its sets is answered by apply(), not asked again.
  if (await updateAlreadyLogged(ctx.updateId, ctx.user.id)) return null;
  const open = await findOpenSession(ctx.user.id);
  if (!open) return null;
  const done = await exerciseSets(ctx.user.id, open.id, ids.g0);
  if (done.length === 0) return null;

  const name = (await pool(ctx)).find((c) => c.id === ids.g0)?.name ?? g.exercise;
  const id = newPendingId();
  const total: Intent = { type: "replace_sets", exercise: name, groups: [{ weight_kg: g.weight_kg, reps: g.reps, sets: g.sets }] };
  const out = {
    text: render.askAddOrTotal(name, g.sets, done.length),
    keyboard: pickKeyboard(id, [{ name: render.addMoreLabel(g.sets, done.length) }, { name: render.totalLabel(g.sets) }]),
  };
  const options = [
    { intent, overrides: ids },
    { intent: total, overrides: { x: ids.g0 } },
  ];
  await saveState(ctx, { pending: withPrompt({ kind: "choice" as const, id, options }, out) });
  return out;
}

async function confirmText(ctx: Ctx, intent: Intent, ids: Record<string, string>) {
  const names = new Map((await pool(ctx)).map((c) => [c.id, c.name]));
  if (intent.type === "log_sets") {
    return render.confirmLog(
      intent.groups.map((g, i) => ({ name: names.get(ids[`g${i}`]) ?? g.exercise, weight: g.weight_kg, reps: g.reps, sets: g.sets })),
    );
  }
  if (intent.type === "correct_set") {
    return render.confirmCorrection(ids.x ? (names.get(ids.x) ?? null) : null, intent.set_number, { weight: intent.weight_kg, reps: intent.reps });
  }
  if (intent.type === "delete_set") return render.confirmDelete(ids.x ? (names.get(ids.x) ?? null) : null, intent.set_number);
  if (intent.type === "replace_sets") {
    return render.confirmRewrite(ids.x ? (names.get(ids.x) ?? intent.exercise) : intent.exercise, intent.groups.map((g) => ({ weight: g.weight_kg, reps: g.reps, sets: g.sets })));
  }
  return "";
}

async function apply(ctx: Ctx, intent: Intent, ids: Record<string, string>): Promise<Out[]> {
  switch (intent.type) {
    case "log_sets": {
      // A retry of an update that already wrote its sets (the first run failed before replying) must not log them again.
      if (await updateAlreadyLogged(ctx.updateId, ctx.user.id)) return [{ text: render.alreadyLogged() }];
      // "3ª série 12x50" when the 3rd set is already logged: confirmed or corrected in place, never added again.
      const { outs, rest } = await settleNumberedSets(ctx, intent, ids);
      if (rest.length === 0) return outs;
      const result = await logSets(
        ctx.user,
        ctx.routine,
        rest.map((i) => ({ exerciseId: ids[`g${i}`], weight: intent.groups[i].weight_kg, reps: intent.groups[i].reps, count: intent.groups[i].sets })),
        new Date(),
        chosenLetter(ctx),
        ctx.updateId,
      );
      if (result.closedBefore) outs.push(summaryOut(result.closedBefore, "inactive"));
      // A concurrent duplicate of this update already wrote the sets: nothing new to announce or complete.
      if (result.replay) return [...outs, { text: render.alreadyLogged() }];
      // The chosen day now lives in the session itself.
      if (ctx.state.dayOverride) await saveState(ctx, { dayOverride: null });
      outs.push({ text: render.setsLogged(result) });
      if (result.complete) {
        const closed = await closeSession(ctx.user, result.sessionId, "complete", ctx.routine);
        if (closed) outs.push(summaryOut(closed, "complete"), await durationPrompt(ctx.user.id, closed));
      }
      return outs;
    }
    case "correct_set": {
      const result = await correctSet(
        ctx.user,
        { exerciseId: ids.x ?? null, setNumber: intent.set_number },
        { weight: intent.weight_kg, reps: intent.reps },
      );
      if (!result) return correctionAsLog(ctx, intent, ids);
      return [{ text: await correctionText(ctx, result) }];
    }
    case "delete_set": {
      // Same replay guard as log_sets: a retried "apaga a última" must not void the set before the one already removed.
      if (await updateAlreadyLogged(ctx.updateId, ctx.user.id)) return [{ text: render.alreadyApplied() }];
      const result = await deleteSet(ctx.user, { exerciseId: ids.x ?? null, setNumber: intent.set_number }, ctx.updateId);
      if (result?.replay) return [{ text: render.alreadyApplied() }];
      if (!result) return [{ text: render.nothingToCorrect() }];
      return [{ text: render.deleted(result, await exerciseSets(ctx.user.id, result.sessionId, result.exerciseId)) }];
    }
    case "replace_sets":
      return replaceSets(ctx, intent, ids);
    case "finish_workout":
      return finishWorkout(ctx);
    case "choose_day":
      return chooseDay(ctx, intent.day);
    case "ask_report":
      return [{ text: await reportText(ctx, intent, ids) }];
    case "setup_routine":
      return proposeRoutine(ctx, intent);
    case "clarify":
      if (!ctx.routine && (intent.reason === "greeting" || intent.reason === "help")) return [{ text: render.onboardingPrompt() }];
      return [{ text: render.clarify(intent.reason) }];
  }
}

/**
 * A "correction" with nothing to correct that states a whole set ("supino 8 reps 30kg" read as a fix) was most likely
 * a set to log: the user is asked to confirm it, never left with "não achei". Anything less stays "não achei".
 */
async function correctionAsLog(ctx: Ctx, intent: Extract<Intent, { type: "correct_set" }>, ids: Record<string, string>): Promise<Out[]> {
  if (!ids.x || intent.set_number !== null || intent.reps === null || intent.weight_kg === null) return [{ text: render.nothingToCorrect() }];
  const log: LogSetsIntent = {
    type: "log_sets",
    groups: [{ exercise: intent.exercise ?? "", exercise_named: true, weight_kg: intent.weight_kg, reps: intent.reps, sets: 1, set_number: null }],
  };
  // Confidence 0: always the confirmation step, since this is not what the model read.
  return execute(ctx, log, { g0: ids.x }, 0, false);
}

type Correction = NonNullable<Awaited<ReturnType<typeof applyCorrection>>>;

/** A correction's reply, with the exercise's sets as they now stand (or "nothing changed"). */
async function correctionText(ctx: Ctx, { item, unchanged }: Correction) {
  const sets = await exerciseSets(ctx.user.id, item.sessionId, item.exerciseId);
  if (unchanged) return render.alreadyThat({ name: item.name, setPosition: item.setPosition, weight: item.to.weight, reps: item.to.reps }, sets);
  return render.corrected(item, sets);
}

/**
 * Groups of a log that name their set position ("3ª série 12x50") and whose position is already taken in the open
 * workout: the same numbers are acknowledged, different ones correct that set. `rest` = indexes still to log.
 */
async function settleNumberedSets(ctx: Ctx, intent: LogSetsIntent, ids: Record<string, string>) {
  const outs: Out[] = [];
  const all = intent.groups.map((_, i) => i);
  if (intent.groups.every((g) => g.set_number === null)) return { outs, rest: all };
  const open = await findOpenSession(ctx.user.id);
  if (!open) return { outs, rest: all };
  const log = await loadLog(ctx.user.id, { sessionId: open.id });

  const rest: number[] = [];
  for (const [i, g] of intent.groups.entries()) {
    const existing = g.set_number === null ? undefined : log.find((s) => s.exerciseId === ids[`g${i}`] && s.setPosition === g.set_number);
    if (!existing) {
      rest.push(i);
      continue;
    }
    const result = await applyCorrection(ctx.user, existing, { weight: g.weight_kg, reps: g.reps });
    outs.push({ text: result ? await correctionText(ctx, result) : render.nothingToCorrect() });
  }
  return { outs, rest };
}

/** The user restated an exercise's sets: make the log match, or log them when there is no recent workout. */
async function replaceSets(ctx: Ctx, intent: ReplaceSetsIntent, ids: Record<string, string>): Promise<Out[]> {
  if (await updateAlreadyLogged(ctx.updateId, ctx.user.id)) return [{ text: render.alreadyApplied() }];
  const desired = intent.groups.flatMap((g) => Array.from({ length: g.sets }, () => ({ weight: g.weight_kg, reps: g.reps })));
  const result = await rewriteExerciseSets(ctx.user, ids.x ?? null, desired, ctx.updateId);
  if (result === "conflict") return [{ text: render.nothingToCorrect() }];
  if (!result) {
    if (!ids.x) return [{ text: render.nothingToCorrect() }];
    const log: LogSetsIntent = {
      type: "log_sets",
      groups: intent.groups.map((g) => ({ exercise: intent.exercise ?? "", exercise_named: true, weight_kg: g.weight_kg, reps: g.reps, sets: g.sets, set_number: null })),
    };
    return apply(ctx, log, Object.fromEntries(log.groups.map((_, i) => [`g${i}`, ids.x])));
  }
  if (result.replay) return [{ text: render.alreadyApplied() }];
  return [{ text: result.changed ? render.rewritten(result.name, result.sets) : render.rewriteUnchanged(result.name, result.sets) }];
}

async function reportText(ctx: Ctx, intent: Extract<Intent, { type: "ask_report" }>, ids: Record<string, string>) {
  switch (intent.scope) {
    case "next_workout":
      // Naming a day in the question ("metas do treino A push") also makes it today's workout.
      if (intent.day) return (await chooseDay(ctx, intent.day))[0].text;
      return reports.nextWorkoutText(ctx.user, ctx.routine, chosenLetter(ctx));
    case "last_workout":
      return reports.lastWorkoutText(ctx.user, ctx.routine);
    case "exercise":
      return ids.x ? reports.exerciseReportText(ctx.user, ids.x) : render.clarify("unknown_exercise");
    case "muscle_group":
      return reports.muscleGroupReportText(ctx.user, intent.muscle_group);
    case "week":
      return reports.weekReportText(ctx.user);
  }
}

/**
 * The user named a day of the routine: it replaces the suggested one until they train it (or the choice
 * expires). Only ever triggered by their message, never by the rotation. A workout already in progress keeps its day.
 */
async function chooseDay(ctx: Ctx, query: string): Promise<Out[]> {
  const days = ctx.routine?.days ?? [];
  const day = findDayByQuery(days, query);
  if (!day) return [{ text: days.length ? render.unknownDay(query, days) : render.onboardingPrompt() }];
  const open = await findOpenSession(ctx.user.id);
  if (open && open.dayId !== day.id) return [{ text: await reports.nextWorkoutText(ctx.user, ctx.routine) }];
  await saveState(ctx, { dayOverride: { letter: day.letter, at: Date.now() } });
  return [{ text: await reports.nextWorkoutText(ctx.user, ctx.routine, day.letter) }];
}

function summaryOut(closed: ClosedSession, reason: "user" | "complete" | "inactive"): Out {
  return {
    text: render.summary({ sessionId: closed.session.id, closeReason: reason, day: closed.day, data: closed.data, next: closed.next }),
    sessionId: closed.session.id,
  };
}

export async function finishWorkout(ctx: Ctx): Promise<Out[]> {
  const open = await findOpenSession(ctx.user.id);
  if (ctx.state.dayOverride) await saveState(ctx, { dayOverride: null });
  // Nothing open: either there is no workout, or an earlier run closed it and failed before replying.
  const closed = open ? await closeSession(ctx.user, open.id, "user", ctx.routine) : await unsentSummary(ctx.user, ctx.routine);
  if (!closed) return [{ text: render.noOpenSession() }];
  return [summaryOut(closed, closed.session.closeReason === "complete" ? "complete" : "user"), await durationPrompt(ctx.user.id, closed)];
}
