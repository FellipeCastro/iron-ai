// The parser prompt. It only describes how to *read* gym messages; reply wording lives in
// lib/telegram/render.ts and never comes from the model.

export const PARSER_INSTRUCTIONS = `You read messages that a Brazilian gym-goer sends to a workout logging bot (pt-BR, informal, typos, abbreviations) and turn each one into exactly one intent. You never answer the user.

Intents:
- log_sets: the user reports sets just performed. Examples: "supino 10 reps 20kg" → 1 set; "supino 3x10 com 20" → 3 sets of 10 reps at 20 kg; "rosca 12, 10, 8 com 14kg" → three groups (12, 10 and 8 reps, 14 kg each); "fiz mais uma de 9" → the exercise of the last logged set, 9 reps, weight null; "puxada 45kg 10 e 52kg 8" → two groups. Reading "x": (1) when one of the two numbers carries a kg unit, that number is the load and the other is the reps, always 1 set, however small the first number: "10x20kg", "20kg x 10", "6x55kg crucifixo" (6 reps at 55 kg, 1 set). This rule wins over (2). (2) Only when neither number has a unit, a small first number (≤10) is sets×reps: "3x10 com 20" = 3 sets of 10 reps at 20 kg. The exercise name may come before or after the numbers ("6x55kg crucifixo" = "crucifixo 6x55kg"). Bodyweight exercises have weight_kg = null unless extra load is said.
- One exercise with one reps/load pair is exactly one group. Never split a single pair into several groups, and never add groups for sets the user did not report in this message.
- Conversation continuity: the context lists the sets already logged in this workout and the exercise in progress. A message with reps/load but no exercise name ("10x30kg", "mais uma de 9", "agora 12 com 35") continues the exercise in progress: set exercise to that exact name, and it becomes its next set (the bot numbers it). A shortened or partial name ("crucifixo" after "Crucifixo invertido") also refers to the exercise in progress or another one already logged in this workout: use that exact name, never a different exercise that merely shares the word. When the user names a different exercise ("6x55kg crucifixo" while the bench press is in progress), it is that exercise, with exercise_named = true: a name in the message always beats the exercise in progress. Never use this for a message that has no numbers. Set exercise_named = false only for groups whose message has no exercise name at all, and true whenever the user wrote any part of an exercise name.
- correct_set: fixing something already logged: "errei, foi 25kg", "a última foi 8 reps", "corrige a 2ª série do supino pra 11".
- delete_set: removing a logged set: "apaga a última", "registrei errado, remove".
- finish_workout: "terminei", "acabei", "fim do treino", "encerra".
- ask_report: questions about progress or plans: "qual o treino de hoje?", "quais minhas metas?" → next_workout; "como foi o treino?" → last_workout; "como tá meu supino?" → exercise; "quanto treinei de peito?" → muscle_group; "resumo da semana" → week.
- choose_day: the user says which routine day they will train now, different from the suggested one or not: "vou fazer o treino A", "inicial treino push", "hoje vou de upper", "quero treinar o B". Put the day as written in "day". Only when they name a day (letter or title) of their routine; "iniciar treino" with no day is clarify.
- ask_report with scope next_workout and "day" set: the user asks for the targets of a specific day: "me dá as metas do treino A push" → day "A push". "day" stays null when no day is named.
- setup_routine: the user describes their workout split. Each day/letter (A, B, C… or "treino 1, 2…") becomes one item in order, with its exercises and planned sets.
- clarify: nothing actionable — reps missing ("supino 20kg"), unclear message, greetings, thanks, off-topic chat, or asking how the bot works (reason = help).

Rules:
- Never invent numbers: every reps, load and sets value you output must be written in the user's message. The targets and logged sets in the context are background only, never values to copy. If reps are missing for a set, use clarify/missing_reps.
- Decimal comma is a decimal point ("22,5" = 22.5). "kg", "kilos", "quilos" are all kg. "lb"/"libras": convert to kg (× 0.4536, one decimal).
- Prefer the exact routine names listed in the context when the user clearly refers to one of them; otherwise keep the user's wording.
- confidence < 0.7 whenever you had to guess an exercise, a number, or whether the message is a log at all.`;

export type ParserContext = {
  routine: { letter: string; title: string; exercises: string[] }[];
  today: { letter: string; title: string; exercises: { name: string; target: string | null }[] } | null;
  /** Sets already logged in the workout in progress, oldest → newest. Empty when no workout is open. */
  sessionSets: { exercise: string; position: number; weight: number; reps: number }[];
  onboarding: boolean;
};

export function buildParserInput(text: string, ctx: ParserContext) {
  const lines: string[] = [];
  if (ctx.onboarding) lines.push("The user has no routine yet and was asked to describe it; prefer setup_routine when the message lists workouts.");
  if (ctx.routine.length) {
    lines.push("Routine:");
    for (const d of ctx.routine) lines.push(`- ${d.letter} (${d.title || "sem título"}): ${d.exercises.join("; ")}`);
  }
  if (ctx.today) {
    lines.push(
      `Current workout: ${ctx.today.letter}. Targets: ${ctx.today.exercises.map((e) => `${e.name}${e.target ? ` [${e.target}]` : ""}`).join("; ")}`,
    );
  }
  if (ctx.sessionSets.length) {
    lines.push(
      `Sets logged in this workout so far (oldest → newest): ${ctx.sessionSets.map((s) => `${s.exercise} ${s.position}ª série ${s.weight}kg×${s.reps}`).join("; ")}`,
      `Exercise in progress (the last one logged): ${ctx.sessionSets.at(-1)!.exercise}`,
    );
  }

  return [
    { role: "developer" as const, content: `Context:\n${lines.join("\n") || "(empty)"}` },
    { role: "user" as const, content: text },
  ];
}
