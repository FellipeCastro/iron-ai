import { matchExercise, normalize, type MatchCandidate } from "@/lib/engine/match";
import type { ParsedMessage } from "./schemas";

// Deterministic checks of the model's answer against the message it read. The prompt already asks for both; these
// guards make them hold even when the model slips: no logged number may be absent from the message, and a message
// that names an exercise is never treated as a nameless continuation of the exercise in progress.

// Spoken numbers (voice notes are transcribed, and people type "duas séries de 10").
const WORDS: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18,
  dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100,
};

/** Every number the message states: digits ("22,5" = 22.5) and number words. */
export function numbersIn(text: string): Set<number> {
  const out = new Set<number>();
  for (const m of text.matchAll(/\d+(?:[.,]\d+)?/g)) out.add(Number(m[0].replace(",", ".")));
  for (const word of normalize(text).split(" ")) if (word in WORDS) out.add(WORDS[word]);
  return out;
}

// Pounds are converted by the model, so the kg value is not in the message.
const POUNDS = /\b(lbs?|libras?)\b/;

/**
 * True when every rep count, load and set count of a write is a number the user wrote. A default of 1 set and an
 * absent load (null) need no source. Corrections are checked the same way, except the set number ("a segunda série").
 */
export function numbersGrounded(parsed: ParsedMessage, text: string): boolean {
  const { intent } = parsed;
  const said = numbersIn(text);
  const pounds = POUNDS.test(normalize(text));
  const ok = (n: number | null) => n === null || said.has(n);
  const okWeight = (w: number | null) => pounds || ok(w);
  if (intent.type === "log_sets") return intent.groups.every((g) => ok(g.reps) && okWeight(g.weight_kg) && (g.sets === 1 || ok(g.sets)));
  if (intent.type === "correct_set") return ok(intent.reps) && okWeight(intent.weight_kg);
  return true;
}

// Units, connectors and continuation words: what is left after removing them (and the numbers) is the exercise name.
const NOT_NAME = new Set(
  [
    "x", "kg", "kgs", "kilo", "kilos", "quilo", "quilos", "lb", "lbs", "libra", "libras", "rep", "reps", "repeticao", "repeticoes",
    "serie", "series", "vez", "vezes", "de", "da", "do", "com", "e", "na", "no", "em", "a", "o", "pra", "para", "por", "cada", "lado",
    "fiz", "fez", "mais", "outra", "outro", "agora", "foi", "foram", "mesmo", "mesma", "peso", "carga", "so", "ai", "ok", "beleza",
    ...Object.keys(WORDS),
  ],
);

/** The exercise name written in a set message, if any: the words left once numbers, units and fillers are gone. */
export function writtenName(text: string): string | null {
  const words = normalize(text)
    .replace(/\d+/g, " ")
    .split(" ")
    .filter((w) => w.length > 1 && !NOT_NAME.has(w));
  // A long leftover is chat ("boa, terminei o supino, agora..."), not a name: leave it to the model.
  return words.length && words.length <= 4 ? words.join(" ") : null;
}

/**
 * The model flagged a group as nameless (inferred from the exercise in progress) although the message names an
 * exercise that resolves on its own: the written name wins, and the group counts as named. Without this, "6x55kg
 * crucifixo" right after the bench press would ask "first set of Crucifixo or an extra bench set?".
 */
export function applyWrittenName(parsed: ParsedMessage, text: string, pool: MatchCandidate[]): ParsedMessage {
  const { intent } = parsed;
  if (intent.type !== "log_sets" || intent.groups.every((g) => g.exercise_named)) return parsed;
  const name = writtenName(text);
  if (!name || !matchExercise(name, pool).match) return parsed;
  return {
    ...parsed,
    intent: { ...intent, groups: intent.groups.map((g) => (g.exercise_named ? g : { ...g, exercise: name, exercise_named: true })) },
  };
}
