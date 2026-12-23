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
  // Set positions ("a terceira série").
  primeira: 1, primeiro: 1, segunda: 2, segundo: 2, terceira: 3, terceiro: 3, quarta: 4, quarto: 4, quinta: 5, quinto: 5,
  sexta: 6, sexto: 6, setima: 7, setimo: 7, oitava: 8, oitavo: 8, nona: 9, nono: 9, decima: 10, decimo: 10,
};

/** Every number the message states: digits ("22,5" = 22.5) and number words. */
export function numbersIn(text: string): Set<number> {
  const out = new Set<number>(numberCounts(text).keys());
  for (const word of normalize(text).split(" ")) if (word in WORDS) out.add(WORDS[word]);
  return out;
}

/** How many times each number is written in digits. */
function numberCounts(text: string): Map<number, number> {
  const out = new Map<number, number>();
  for (const m of text.matchAll(/\d+(?:[.,]\d+)?/g)) {
    const n = Number(m[0].replace(",", "."));
    out.set(n, (out.get(n) ?? 0) + 1);
  }
  return out;
}

// Pounds are converted by the model, so the kg value is not in the message.
const POUNDS = /\b(lbs?|libras?)\b/;

/**
 * True when every rep count, load and set count of a write is a number the user wrote. A default of 1 set and an
 * absent load (null) need no source. Corrections are checked the same way, except the set number ("a segunda série").
 */
export function numbersGrounded(parsed: ParsedMessage, text: string, earlier?: Earlier): boolean {
  const { intent } = parsed;
  const said = numbersIn(text);
  const pounds = POUNDS.test(normalize(text));
  const ok = (n: number | null) => n === null || said.has(n);
  const okWeight = (w: number | null) => pounds || ok(w);
  if (intent.type === "log_sets") {
    // A set count the user never wrote is fine when it only merges sets they listed one by one ("8 reps × 30 kg" on
    // two lines = 2 sets): every merged set needs its own occurrence of the rep count in the message.
    const counts = numberCounts(text);
    const repsUsed = new Map<number, number>();
    for (const g of intent.groups) repsUsed.set(g.reps, (repsUsed.get(g.reps) ?? 0) + g.sets);
    const listed = (g: (typeof intent.groups)[number]) => (repsUsed.get(g.reps) ?? 0) <= (counts.get(g.reps) ?? 0);
    return intent.groups.every((g) => ok(g.reps) && okWeight(g.weight_kg) && (g.sets === 1 || ok(g.sets) || listed(g)));
  }
  if (intent.type === "correct_set") return ok(intent.reps) && okWeight(intent.weight_kg);
  if (intent.type === "replace_sets") {
    // A restatement may reuse what the user said before or what is already logged ("é a terceira série" keeps the
    // logged values). Still nothing the user never wrote: the targets are not a source.
    const known = new Set([...said, ...(earlier?.userTexts ?? []).flatMap((t) => [...numbersIn(t)]), ...(earlier?.logged ?? [])]);
    const okKnown = (n: number | null) => n === null || known.has(n);
    // Regrouping sets already logged ("2 de 12x50") needs no new number; more sets than logged must have been said.
    const okCount = (n: number) => n === 1 || okKnown(n) || n <= (earlier?.loggedCount ?? 0);
    return intent.groups.every((g) => okKnown(g.reps) && (pounds || okKnown(g.weight_kg)) && okCount(g.sets));
  }
  return true;
}

/** What the user said or logged before this message: allowed sources for a restatement (replace_sets). */
export type Earlier = { userTexts: string[]; logged: number[]; loggedCount: number };

/** A set position the user did not say ("3ª série") is dropped rather than trusted: the set is then just logged. */
export function groundSetNumbers(parsed: ParsedMessage, text: string): ParsedMessage {
  const { intent } = parsed;
  if (intent.type !== "log_sets") return parsed;
  const said = numbersIn(text);
  return { ...parsed, intent: { ...intent, groups: intent.groups.map((g) => (g.set_number === null || said.has(g.set_number) ? g : { ...g, set_number: null })) } };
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
