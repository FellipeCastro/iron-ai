"use server";

import { isClerkAPIResponseError } from "@clerk/nextjs/errors";
import { clerkClient } from "@clerk/nextjs/server";
import * as Sentry from "@sentry/nextjs";
import { tasks } from "@trigger.dev/sdk";
import { refresh } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { runAsUser } from "@/db";
import { currentAppUser } from "@/lib/data/load";
import { isDatabaseUnavailable, SERVICE_UNAVAILABLE } from "@/lib/db-errors";
import { MAX_DURATION_MIN } from "@/lib/engine/duration";
import { MAX_SET_REPS, MAX_SET_WEIGHT_KG } from "@/lib/engine/session-edit";
import { DAY_LETTERS, MAX_PLANNED_SETS, planRenames, renameNow, RoutineError, saveRoutine } from "@/lib/services/routine";
import { BillingDeletionError, deleteBilling, deleteUserData } from "@/lib/services/account";
import { createCheckoutUrl, createPortalUrl, usableCheckoutUrl } from "@/lib/services/billing";
import { CheckoutInProgressError, countCheckoutAttempt } from "@/lib/services/checkout-slot";
import { TooManyAttemptsError } from "@/lib/limits/attempts";
import { IdempotencyInProgressError, IdempotencyKeyReusedError, runOnce } from "@/lib/idempotency";
import { userHasAccess } from "@/lib/services/access";
import { createLinkToken, unlinkTelegram, updateSettings } from "@/lib/services/users";
import { enqueue } from "@/lib/trace";
import type { rebuildTargetsTask } from "@/trigger/rebuild-targets";
import { addSetToSession, deleteExerciseFromSession, deleteSessionById, deleteSetById, editSetById, rebuildTargets, saveSessionEdit, SetAlreadyAddedError, setSessionDuration } from "@/lib/services/workout";

// Server Actions for the (app) pages. Each one resolves the signed-in user itself (they are reachable
// by direct POST) and validates its input with Zod. Changes that alter what the bot does (routine, reminders,
// Telegram link, account) are logged to Sentry as audit events, with the internal user id only.

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string; code?: "checkout_expired" | "set_already_added" };

const fail = (error: string): ActionResult<never> => ({ ok: false, error });

const TOO_MANY_ATTEMPTS = "Muitas tentativas seguidas. Espere alguns minutos e tente de novo.";
const SUBSCRIPTION_REQUIRED = "Sua assinatura não está ativa. Assine para continuar.";

/**
 * The signed-in user, or null without access. The pages redirect, but Server Actions are reachable by direct
 * POST, so every action that changes training data checks the subscription itself. Settings, Telegram linking,
 * Checkout, the billing portal and account deletion stay open so a lapsed user can fix billing or leave.
 */
async function subscriber() {
  const user = await currentAppUser();
  return (await userHasAccess(user.id)) ? user : null;
}

/**
 * Server Actions are not traced automatically: this gives each one a named span, joined to the browser
 * trace through the request headers. Form data and responses are deliberately not recorded (no PII).
 * A database outage, already reported to Sentry by the instrumentation, becomes an answer the page can show.
 */
async function traced<T>(name: string, action: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await Sentry.withServerActionInstrumentation(name, { headers: await headers() }, action);
  } catch (err) {
    if (isDatabaseUnavailable(err)) return fail(SERVICE_UNAVAILABLE);
    throw err;
  }
}

/** Answer for an error the action already caught and reported: the outage notice, or what failed. */
const failure = (err: unknown, text: string) => fail(isDatabaseUnavailable(err) ? SERVICE_UNAVAILABLE : text);

const RoutineInput = z
  .array(
    z.object({
      title: z.string().trim().max(60),
      exercises: z
        .array(
          z.object({
            // Lower case, as Postgres returns it: the renames and removals are matched by id in memory.
            id: z.uuid().toLowerCase(),
            plannedSets: z.number().int().min(1).max(MAX_PLANNED_SETS),
            // Only sent when the user edited the name.
            name: z.string().trim().min(1).max(80).optional(),
            // Sets deleted from this exercise in this edit, in order (see saveRoutine).
            removedPositions: z.array(z.number().int().min(1).max(MAX_PLANNED_SETS)).max(MAX_PLANNED_SETS).optional(),
          }),
        )
        .max(20),
    }),
  )
  .min(1)
  .max(DAY_LETTERS.length);

/** Exercises renamed on save: old id -> the exercise the routine now points at. */
export type RenamedExercises = Record<string, { id: string; name: string }>;

// The routine version the editor started from (0 = none). Optional so a page loaded before this existed still saves.
const SaveOptions = z.object({ baseVersion: z.number().int().min(0).optional() }).optional();

export async function saveRoutineAction(
  input: z.input<typeof RoutineInput>,
  options?: z.input<typeof SaveOptions>,
): Promise<ActionResult<{ renamed: RenamedExercises; version: number }>> {
  return traced("saveRoutineAction", async () => {
    const user = await subscriber();
    if (!user) return fail(SUBSCRIPTION_REQUIRED);
    const parsed = RoutineInput.safeParse(input);
    const parsedOptions = SaveOptions.safeParse(options);
    if (!parsed.success || !parsedOptions.success) return fail("Treinos inválidos. Confira os treinos e tente de novo.");
    let renamed: RenamedExercises = {};
    let removedCount = 0;
    let version = 0;
    try {
      const requests = parsed.data.flatMap((d) => d.exercises.flatMap((e) => (e.name ? [{ id: e.id, name: e.name }] : [])));
      const baseVersion = parsedOptions.data?.baseVersion;
      const plan = await runAsUser(user.id, () => (baseVersion === undefined ? renameNow : planRenames)(user.id, requests));
      renamed = plan.renamed;
      const days = parsed.data.map((d, i) => ({
        title: d.title || `Treino ${DAY_LETTERS[i]}`,
        exercises: d.exercises.map((e) => ({
          exerciseId: renamed[e.id]?.id ?? e.id,
          plannedSets: e.plannedSets,
          // Set removals are discarded when the rename points the routine at another exercise (a fresh copy of a
          // catalog one, or an existing custom exercise of that name, which may have its own history): the positions
          // were numbered against the old exercise's plan, so they mean nothing for the destination, whose targets
          // stay as its own history makes them. The old exercise's history is left untouched too.
          ...(renamed[e.id] && renamed[e.id].id !== e.id ? {} : { removedPositions: e.removedPositions }),
        })),
      }));
      const saved = await runAsUser(user.id, () => saveRoutine(user.id, days, { baseVersion, renames: plan.writes }));
      const { removedFrom } = saved;
      version = saved.version;
      removedCount = removedFrom.length;
      // The removals are saved: a failed rebuild must not fail the save. A background task retries it, so the
      // targets catch up without waiting for the user's next set of those exercises.
      try {
        await runAsUser(user.id, () => rebuildTargets(user, removedFrom));
      } catch (err) {
        Sentry.logger.warn("Target rebuild after set removal failed", { user_id: user.id, error_type: err instanceof Error ? err.name : typeof err });
        await enqueue("rebuild-targets", ({ metadata }) =>
          tasks.trigger<typeof rebuildTargetsTask>("rebuild-targets", { userId: user.id, exerciseIds: removedFrom }, { metadata, tags: [`user_${user.id}`] }),
        ).catch((enqueueErr) => Sentry.captureException(enqueueErr, { tags: { action: "rebuild_targets_enqueue" } }));
      }
    } catch (err) {
      if (!(err instanceof RoutineError)) {
        // Not a rule: a database error carries the SQL and its parameters in the message, so it never reaches the user.
        Sentry.captureException(err, { tags: { action: "save_routine" } });
        return failure(err, "Não foi possível salvar os treinos. Tente de novo.");
      }
      Sentry.logger.warn("Routine save rejected", { user_id: user.id, error_type: err.name });
      return fail(err.message);
    }
    Sentry.logger.info("Routine saved", {
      user_id: user.id,
      day_count: parsed.data.length,
      exercise_count: parsed.data.reduce((sum, d) => sum + d.exercises.length, 0),
      renamed_count: Object.keys(renamed).length,
      sets_removed_from: removedCount,
      source: "web",
    });
    refresh();
    return { ok: true, data: { renamed, version } };
  });
}

const DurationInput = z.object({ sessionId: z.uuid(), minutes: z.number().int().min(1).max(MAX_DURATION_MIN) });

export async function updateSessionDurationAction(input: z.input<typeof DurationInput>): Promise<ActionResult> {
  return traced("updateSessionDurationAction", async () => {
    const user = await subscriber();
    if (!user) return fail(SUBSCRIPTION_REQUIRED);
    const parsed = DurationInput.safeParse(input);
    if (!parsed.success) return fail("Duração inválida. Use entre 1 e 600 minutos.");
    const { sessionId, minutes } = parsed.data;
    if (!(await runAsUser(user.id, () => setSessionDuration(user.id, sessionId, minutes)))) return fail("Treino não encontrado.");
    Sentry.logger.info("Session duration edited", { user_id: user.id, minutes: parsed.data.minutes, source: "web" });
    refresh();
    return { ok: true, data: undefined };
  });
}

const SetEditInput = z.object({ setId: z.uuid(), weight: z.number().min(0).max(1000), reps: z.number().int().min(1).max(100) });

export async function updateSetAction(input: z.input<typeof SetEditInput>): Promise<ActionResult> {
  return traced("updateSetAction", async () => {
    const user = await subscriber();
    if (!user) return fail(SUBSCRIPTION_REQUIRED);
    const parsed = SetEditInput.safeParse(input);
    if (!parsed.success) return fail("Valores inválidos. Carga até 1000 kg e de 1 a 100 repetições.");
    const { setId, weight, reps } = parsed.data;
    if (!(await runAsUser(user.id, () => editSetById(user, setId, { weight, reps })))) return fail("Série não encontrada.");
    Sentry.logger.info("Set edited", { user_id: user.id, source: "web" });
    refresh();
    return { ok: true, data: undefined };
  });
}

export async function deleteSetAction(input: { setId: string }): Promise<ActionResult<{ sessionEmpty: boolean }>> {
  return traced("deleteSetAction", async () => {
    const user = await subscriber();
    if (!user) return fail(SUBSCRIPTION_REQUIRED);
    const parsed = z.object({ setId: z.uuid() }).safeParse(input);
    if (!parsed.success) return fail("Série inválida.");
    const { setId } = parsed.data;
    const result = await runAsUser(user.id, () => deleteSetById(user, setId));
    if (!result) return fail("Série não encontrada.");
    Sentry.logger.info("Set deleted", { user_id: user.id, source: "web" });
    refresh();
    return { ok: true, data: result };
  });
}

export async function deleteExerciseFromSessionAction(input: { sessionId: string; exerciseId: string }): Promise<ActionResult<{ sessionEmpty: boolean }>> {
  return traced("deleteExerciseFromSessionAction", async () => {
    const user = await subscriber();
    if (!user) return fail(SUBSCRIPTION_REQUIRED);
    const parsed = z.object({ sessionId: z.uuid(), exerciseId: z.uuid() }).safeParse(input);
    if (!parsed.success) return fail("Exercício inválido.");
    const { sessionId, exerciseId } = parsed.data;
    const result = await runAsUser(user.id, () => deleteExerciseFromSession(user, sessionId, exerciseId));
    if (!result) return fail("Exercício não encontrado neste treino.");
    Sentry.logger.info("Exercise removed from session", { user_id: user.id, source: "web" });
    refresh();
    return { ok: true, data: result };
  });
}

const SetAddInput = SetEditInput.omit({ setId: true }).extend({
  sessionId: z.uuid(),
  exerciseId: z.uuid(),
  // One per attempt, resent on every retry of it. Optional so a page loaded before this existed still saves.
  idempotencyKey: z.uuid().optional(),
});

export async function addSetAction(input: z.input<typeof SetAddInput>): Promise<ActionResult> {
  return traced("addSetAction", async () => {
    const user = await subscriber();
    if (!user) return fail(SUBSCRIPTION_REQUIRED);
    const parsed = SetAddInput.safeParse(input);
    if (!parsed.success) return fail("Valores inválidos. Carga até 1000 kg e de 1 a 100 repetições.");
    const { sessionId, idempotencyKey: requestId, ...set } = parsed.data;
    try {
      if (!(await runAsUser(user.id, () => addSetToSession(user, sessionId, { ...set, requestId })))) return fail("Treino ou exercício não encontrado.");
    } catch (err) {
      if (!(err instanceof SetAlreadyAddedError)) throw err;
      // Shows the set that was saved, so the user can decide whether they still want another one.
      refresh();
      return { ok: false, error: "A tentativa anterior já tinha salvado uma série. Confira o treino antes de adicionar outra.", code: "set_already_added" };
    }
    Sentry.logger.info("Set added", { user_id: user.id, source: "web" });
    refresh();
    return { ok: true, data: undefined };
  });
}

// The weight as the column stores it, so a repeated save is recognized.
const SetLoad = {
  weight: z.number().min(0).max(MAX_SET_WEIGHT_KG).transform((kg) => Math.round(kg * 100) / 100),
  reps: z.number().int().min(1).max(MAX_SET_REPS),
};
const unique = (ids: string[]) => new Set(ids).size === ids.length;

const SessionEditInput = z
  .object({
    sessionId: z.uuid(),
    // Every set the page showed: the save is refused if the workout has others by now.
    // Ids in lower case, as Postgres returns them: they are matched in memory.
    baseSetIds: z.array(z.uuid().toLowerCase()).max(500),
    kept: z.array(z.object({ id: z.uuid().toLowerCase(), ...SetLoad })).max(500),
    // `requestId`: one per new set, resent on every retry.
    added: z.array(z.object({ requestId: z.uuid().toLowerCase(), exerciseId: z.uuid().toLowerCase(), ...SetLoad })).max(100),
  })
  .refine((e) => unique(e.baseSetIds) && unique(e.kept.map((k) => k.id)) && unique(e.added.map((a) => a.requestId)))
  .refine((e) => e.kept.every((k) => e.baseSetIds.includes(k.id)))
  // Emptying a workout is deleting it, which has its own action and confirmation.
  .refine((e) => e.kept.length + e.added.length > 0);

/** Saves all the changes made to a finished workout on its page at once. */
export async function saveSessionAction(input: z.input<typeof SessionEditInput>): Promise<ActionResult> {
  return traced("saveSessionAction", async () => {
    const user = await subscriber();
    if (!user) return fail(SUBSCRIPTION_REQUIRED);
    const parsed = SessionEditInput.safeParse(input);
    if (!parsed.success) return fail("Treino inválido. Confira as séries: carga até 1000 kg e de 1 a 100 repetições.");
    const { sessionId, ...edit } = parsed.data;
    const result = await runAsUser(user.id, () => saveSessionEdit(user, sessionId, edit));
    if (result === "not_found") return fail("Treino ou exercício não encontrado.");
    if (result === "conflict") return fail("Este treino mudou desde que você abriu a página. Recarregue para ver a versão atual.");
    Sentry.logger.info("Session edited", { user_id: user.id, set_count: edit.kept.length + edit.added.length, added_count: edit.added.length, source: "web" });
    refresh();
    return { ok: true, data: undefined };
  });
}

export async function deleteSessionAction(input: { sessionId: string }): Promise<ActionResult> {
  return traced("deleteSessionAction", async () => {
    const user = await subscriber();
    if (!user) return fail(SUBSCRIPTION_REQUIRED);
    const parsed = z.object({ sessionId: z.uuid() }).safeParse(input);
    if (!parsed.success) return fail("Treino inválido.");
    const { sessionId } = parsed.data;
    if (!(await runAsUser(user.id, () => deleteSessionById(user, sessionId)))) return fail("Treino não encontrado.");
    Sentry.logger.info("Session deleted", { user_id: user.id, source: "web" });
    refresh();
    return { ok: true, data: undefined };
  });
}

const SettingsInput = z.object({
  timezone: z.string().refine((tz) => Intl.supportedValuesOf("timeZone").includes(tz) || tz === "UTC", "Fuso inválido"),
  reminderTime: z.union([z.literal(""), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)]),
  trainingDays: z.array(z.number().int().min(1).max(7)).max(7),
  weightIncrementKg: z.number().min(0.25).max(10),
});

export async function saveSettingsAction(input: z.input<typeof SettingsInput>): Promise<ActionResult> {
  return traced("saveSettingsAction", async () => {
    const user = await currentAppUser();
    const parsed = SettingsInput.safeParse(input);
    if (!parsed.success) return fail("Preferências inválidas.");
    const { timezone, reminderTime, trainingDays, weightIncrementKg } = parsed.data;
    const settings = { timezone, reminderTime: reminderTime || null, trainingDays: [...new Set(trainingDays)].sort(), weightIncrementKg };
    await runAsUser(user.id, async () => void (await updateSettings(user.id, settings)));
    // Answers "why didn't my reminder arrive?": the reminder setup in effect and when it changed.
    Sentry.logger.info("Settings saved", {
      user_id: user.id,
      timezone,
      reminder_enabled: Boolean(reminderTime),
      ...(reminderTime && { reminder_time: reminderTime }),
      training_day_count: new Set(trainingDays).size,
      weight_increment_kg: weightIncrementKg,
    });
    refresh();
    return { ok: true, data: undefined };
  });
}

/** Single-use deep link that opens the bot and links the chat (valid for 15 minutes). */
export async function createTelegramLinkAction(): Promise<ActionResult<{ url: string }>> {
  return traced("createTelegramLinkAction", async () => {
    const user = await currentAppUser();
    const bot = process.env.TELEGRAM_BOT_USERNAME;
    if (!bot) return fail("Bot do Telegram não configurado.");
    try {
      const token = await runAsUser(user.id, () => createLinkToken(user.id));
      return { ok: true, data: { url: `https://t.me/${bot.replace(/^@/, "")}?start=${token}` } };
    } catch (err) {
      if (!(err instanceof TooManyAttemptsError)) throw err;
      Sentry.logger.warn("Telegram link rate limited", { user_id: user.id });
      return fail(TOO_MANY_ATTEMPTS);
    }
  });
}

export async function disconnectTelegramAction(): Promise<ActionResult> {
  return traced("disconnectTelegramAction", async () => {
    const user = await currentAppUser();
    await runAsUser(user.id, async () => void (await unlinkTelegram(user.id)));
    Sentry.logger.info("Telegram unlinked", { user_id: user.id });
    refresh();
    return { ok: true, data: undefined };
  });
}

const CheckoutInput = z.object({
  plan: z.enum(["monthly", "annual"]),
  // Idempotency-Key of this checkout attempt (UUID v4, generated by the client and resent on every retry). Server
  // Actions cannot carry custom headers, so it travels in the input. Optional so a page loaded before this existed
  // keeps working; the per-user checkout lease (lib/services/billing.ts) still covers those requests.
  idempotencyKey: z.uuid({ version: "v4" }).optional(),
});

/**
 * Stripe Checkout for the chosen plan; the client redirects to the returned URL. The same idempotency key always
 * gets the same answer, and two requests with it running at once open Checkout only once.
 */
export async function startCheckoutAction(input: z.input<typeof CheckoutInput>): Promise<ActionResult<{ url: string }>> {
  return traced("startCheckoutAction", async () => {
    const user = await currentAppUser();
    const parsed = CheckoutInput.safeParse(input);
    if (!parsed.success) return fail(parsed.error.issues.some((i) => i.path[0] === "idempotencyKey") ? "Tentativa de pagamento inválida. Recarregue a página." : "Plano inválido.");
    const { plan } = parsed.data;
    // z.uuid accepts upper case, but Stripe compares keys byte for byte: one spelling for the claim and for Stripe.
    const idempotencyKey = parsed.data.idempotencyKey?.toLowerCase();
    try {
      await countCheckoutAttempt(user.id);
      const open = () => createCheckoutUrl(user, plan);
      const saved = idempotencyKey ? await runOnce({ userId: user.id, scope: "checkout", key: idempotencyKey, fingerprint: plan }, open) : await open();
      // A replayed answer may be a Session that expired meanwhile: never hand that back as a success. The saved
      // record stays as is; the picker retries with a fresh key.
      const url = idempotencyKey ? await usableCheckoutUrl(user, saved) : saved;
      if (!url) return { ok: false, error: "O pagamento expirou. Tente de novo.", code: "checkout_expired" };
      Sentry.logger.info("Checkout started", { user_id: user.id, plan });
      return { ok: true, data: { url } };
    } catch (err) {
      if (err instanceof IdempotencyKeyReusedError) return fail("Essa tentativa de pagamento era de outro plano. Recarregue a página.");
      if (err instanceof IdempotencyInProgressError || err instanceof CheckoutInProgressError) return fail("Seu pagamento ainda está sendo aberto. Tente de novo em instantes.");
      if (err instanceof TooManyAttemptsError) {
        Sentry.logger.warn("Checkout rate limited", { user_id: user.id });
        return fail(TOO_MANY_ATTEMPTS);
      }
      Sentry.captureException(err, { tags: { action: "start_checkout" } });
      return failure(err, "Não foi possível abrir o pagamento. Tente de novo.");
    }
  });
}

/** Stripe Customer Portal: cancel, switch plan, update the card, invoices. */
export async function openBillingPortalAction(): Promise<ActionResult<{ url: string }>> {
  return traced("openBillingPortalAction", async () => {
    const user = await currentAppUser();
    try {
      return { ok: true, data: { url: await createPortalUrl(user) } };
    } catch (err) {
      Sentry.captureException(err, { tags: { action: "open_billing_portal" } });
      return failure(err, "Não foi possível abrir o gerenciamento da assinatura. Tente de novo.");
    }
  });
}

/**
 * Hard delete, in the order that never leaves a login without data or a charge without an account:
 * Stripe (stops billing) → Clerk (removes the login) → database (every user table cascades from `users`).
 * Each step is idempotent, so a failure at any point can be retried from the start.
 */
export async function deleteAccountAction(): Promise<ActionResult> {
  return traced("deleteAccountAction", async () => {
    const user = await currentAppUser();
    try {
      await deleteBilling(user);
    } catch (err) {
      if (!(err instanceof BillingDeletionError)) throw err;
      // Nothing was deleted yet: the user can retry.
      Sentry.captureException(err.cause, { tags: { action: "delete_account_billing" } });
      return fail("Não conseguimos cancelar sua assinatura. Tente de novo.");
    }
    try {
      const clerk = await clerkClient();
      await clerk.users.deleteUser(user.clerkId);
    } catch (err) {
      // A 404 means a concurrent or earlier attempt already removed the login.
      if (!(isClerkAPIResponseError(err) && err.status === 404)) {
        // The login and the data are still there (billing is already stopped): the user can retry.
        Sentry.captureException(err, { tags: { action: "delete_account" } });
        return fail("Não conseguimos apagar sua conta agora. Tente de novo.");
      }
    }
    try {
      await deleteUserData(user);
    } catch (err) {
      // The login is gone, so the Clerk user.deleted webhook (clerk-user-deleted) finishes the deletion.
      Sentry.captureException(err, { tags: { action: "delete_account_data" } });
    }
    Sentry.logger.info("Account deleted", { user_id: user.id });
    return { ok: true, data: undefined };
  });
}
