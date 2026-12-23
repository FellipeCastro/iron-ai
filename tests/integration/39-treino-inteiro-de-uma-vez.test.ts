import { and, eq, isNull } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { db, sessions, setEntries, telegramLinks } from "@/db";
import { handleUpdate } from "@/lib/bot/handle-update";
import { loadRoutine, saveRoutine } from "@/lib/services/routine";
import * as render from "@/lib/telegram/render";
import { createExercise, createSubscribedUser, linkTelegram } from "./helpers/factories";
import { openaiState, telegramCalls, telegramTexts } from "./helpers/mocks";
import { telegramCallbackUpdate, telegramTextUpdate } from "./helpers/requests";
import { track } from "./helpers/in-flight";

// Caso real (23/12): o usuário mandou o treino inteiro numa mensagem, fora do horário e sem sessão aberta. O modelo
// juntou as linhas iguais ("8 reps × 30 kg" duas vezes = sets 2), o "2" não está no texto, e a checagem de números
// trocou tudo por "Não entendi direito". No reenvio "supino 8 reps 30kg", o modelo leu uma correção e o bot respondeu
// "Não achei nenhuma série recente". Nada foi registrado.
beforeEach(() => vi.stubEnv("FAST_PATH", "off"));

const opts = { isLastAttempt: true, log: vi.fn(), report: vi.fn() };
const CHAT = 39;
type Update = ReturnType<typeof telegramTextUpdate> | ReturnType<typeof telegramCallbackUpdate>;
const handle = (update: Update) => track(handleUpdate(update as never, opts));

const LIST = [
  "• Supino reto com barra:",
  "  8 reps × 30 kg",
  "  8 reps × 30 kg",
  "• Crucifixo na máquina (peck deck):",
  "  5 reps × 65 kg",
  "  10 reps × 70 kg",
  "• Desenvolvimento na máquina:",
  "  10 reps × 30 kg",
  "  10 reps × 30 kg",
  "• Elevação lateral na máquina:",
  "  10 reps × 10 kg",
  "  10 reps × 10 kg",
  "• Tríceps na polia (barra):",
  "  8 reps × 30 kg",
  "  8 reps × 30 kg",
  "• Tríceps francês:",
  "  6 reps × 20 kg",
  "  6 reps × 20 kg",
].join("\n");

const group = (exercise: string, reps: number, weight_kg: number, sets = 1) => ({ exercise, exercise_named: true, weight_kg, reps, sets, set_number: null });

// O que o modelo devolveu em produção: linhas iguais juntadas num grupo com sets = 2.
const MERGED = {
  intent: {
    type: "log_sets",
    groups: [
      group("Supino reto com barra", 8, 30, 2),
      group("Crucifixo na máquina (peck deck)", 5, 65),
      group("Crucifixo na máquina (peck deck)", 10, 70),
      group("Desenvolvimento na máquina", 10, 30, 2),
      group("Elevação lateral na máquina", 10, 10, 2),
      group("Tríceps na polia (barra)", 8, 30, 2),
      group("Tríceps francês", 6, 20, 2),
    ],
  },
  confidence: 0.98,
};

/** Rotina Pull (A) e Push (B): pelo rodízio o próximo seria A, mas a lista é do B. */
async function pushPullUser() {
  const { user } = await createSubscribedUser("active");
  await linkTelegram(user.id, CHAT);
  const make = (name: string, aliases: string[] = []) => createExercise({ name, aliases });
  const puxada = await make("Puxada frontal na polia", ["puxada"]);
  const remada = await make("Remada baixa", ["remada"]);
  const push = [
    await make("Supino reto com barra", ["supino"]),
    await make("Crucifixo na máquina (peck deck)", ["peck deck"]),
    await make("Desenvolvimento na máquina"),
    await make("Elevação lateral na máquina"),
    await make("Tríceps na polia (barra)"),
    await make("Tríceps francês"),
  ];
  await saveRoutine(user.id, [
    { title: "Pull", exercises: [puxada, remada].map((e) => ({ exerciseId: e.id, plannedSets: 2 })) },
    { title: "Push", exercises: push.map((e) => ({ exerciseId: e.id, plannedSets: 2 })) },
  ]);
  return user;
}

const validSets = async (userId: string) =>
  (
    await db
      .select({ set: setEntries })
      .from(setEntries)
      .innerJoin(sessions, eq(sessions.id, setEntries.sessionId))
      .where(and(eq(sessions.userId, userId), isNull(setEntries.voidedAt)))
  ).map((r) => r.set);

const sessionDayLetter = async (userId: string) => {
  const [session] = await db.select().from(sessions).where(eq(sessions.userId, userId));
  const routine = await loadRoutine(userId);
  return routine?.days.find((d) => d.id === session.dayId)?.letter;
};

type Button = { text: string; callback_data: string };
const lastKeyboard = (): Button[] => {
  const call = [...telegramCalls].reverse().find((c) => c.body.reply_markup);
  return (call?.body.reply_markup as { inline_keyboard: Button[][] } | undefined)?.inline_keyboard.flat() ?? [];
};

describe("bot — treino inteiro numa mensagem", () => {
  it("quando o modelo junta linhas iguais (sets = 2), então registra as 12 séries no dia dos exercícios (Push), não no do rodízio", async () => {
    const user = await pushPullUser();
    openaiState.parsed = MERGED;

    const result = await handle(telegramTextUpdate(CHAT, LIST));

    expect(result).toMatchObject({ status: "processed", intent: "log_sets" });
    expect(telegramTexts()).not.toContain(render.clarify("ambiguous"));
    const sets = await validSets(user.id);
    expect(sets).toHaveLength(12);
    expect(sets.map((s) => [s.reps, s.weight]).sort()).toEqual(
      [[8, 30], [8, 30], [5, 65], [10, 70], [10, 30], [10, 30], [10, 10], [10, 10], [8, 30], [8, 30], [6, 20], [6, 20]].sort(),
    );
    expect(await sessionDayLetter(user.id)).toBe("B");
  });

  it("quando o mesmo update chega 2 vezes, então as séries são gravadas uma vez só", async () => {
    const user = await pushPullUser();
    openaiState.parsed = MERGED;
    const update = telegramTextUpdate(CHAT, LIST);

    await handle(update);
    await handle(update);

    expect(await validSets(user.id)).toHaveLength(12);
  });

  it("quando o mesmo update chega 2 vezes ao mesmo tempo, então as séries são gravadas uma vez só", async () => {
    const user = await pushPullUser();
    openaiState.parsed = MERGED;
    const update = telegramTextUpdate(CHAT, LIST);

    await Promise.all([handle(update), handle(update)]);

    expect(await validSets(user.id)).toHaveLength(12);
    expect(await db.select().from(sessions).where(eq(sessions.userId, user.id))).toHaveLength(1);
  });

  it("quando o modelo inventa mais séries do que as linhas escritas, então continua pedindo para reformular", async () => {
    const user = await pushPullUser();
    openaiState.parsed = { intent: { type: "log_sets", groups: [group("Supino reto com barra", 8, 30, 3)] }, confidence: 0.98 };

    await handle(telegramTextUpdate(CHAT, "Supino reto com barra:\n8 reps × 30 kg\n8 reps × 30 kg"));

    expect(telegramTexts()).toEqual([render.clarify("ambiguous")]);
    expect(await validSets(user.id)).toHaveLength(0);
  });
});

describe("bot — série completa lida como correção sem nada para corrigir", () => {
  const asCorrection = { intent: { type: "correct_set", exercise: "supino", set_number: null, weight_kg: 30, reps: 8 }, confidence: 0.98 };

  it("quando não há série para corrigir, então pergunta se é para registrar e não grava nada ainda", async () => {
    const user = await pushPullUser();
    openaiState.parsed = asCorrection;

    await handle(telegramTextUpdate(CHAT, "supino 8 reps 30kg"));

    expect(telegramTexts()).toEqual([render.confirmLog([{ name: "Supino reto com barra", weight: 30, reps: 8, sets: 1 }])]);
    expect(lastKeyboard().map((b) => b.text)).toEqual(["✅ Confirmar", "✖️ Cancelar"]);
    expect(await validSets(user.id)).toHaveLength(0);
    const [link] = await db.select().from(telegramLinks).where(eq(telegramLinks.userId, user.id));
    expect((link.chatState as { pending: { kind: string } }).pending).toMatchObject({ kind: "confirm" });
  });

  it("quando confirma (2 toques no mesmo botão), então grava a série uma vez só", async () => {
    const user = await pushPullUser();
    openaiState.parsed = asCorrection;
    await handle(telegramTextUpdate(CHAT, "supino 8 reps 30kg"));
    const ok = lastKeyboard().find((b) => b.text.includes("Confirmar"))!.callback_data;

    await handle(telegramCallbackUpdate(CHAT, ok));
    await handle(telegramCallbackUpdate(CHAT, ok));

    const sets = await validSets(user.id);
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ reps: 8, weight: 30 });
  });

  it("quando a correção não traz série completa (só a carga), então segue respondendo 'não achei'", async () => {
    const user = await pushPullUser();
    openaiState.parsed = { intent: { type: "correct_set", exercise: "supino", set_number: null, weight_kg: 30, reps: null }, confidence: 0.98 };

    await handle(telegramTextUpdate(CHAT, "supino foi 30kg"));

    expect(telegramTexts()).toEqual([render.nothingToCorrect()]);
    expect(await validSets(user.id)).toHaveLength(0);
  });
});
