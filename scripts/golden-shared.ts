import { normalize } from "../lib/engine/match";
import type { ParserContext } from "../lib/ai/prompts";
import { ParsedMessage } from "../lib/ai/schemas";

// Shared by export-golden and eval-parser: the golden set is a JSON file of real messages with the intent
// a human confirmed for each one.

export const GOLDEN_PATH = "scripts/golden/golden.json";

export type GoldenCase = {
  text: string;
  /** What the parser is told about the conversation. Not stored with messages, so exports start empty. */
  context: ParserContext;
  /** What the bot understood when the message arrived. Edit it to the correct intent, then set `reviewed`. */
  expected: ParsedMessage["intent"];
  /** Other intents that are equally right for this message (e.g. delete the duplicate vs restate the exercise). */
  alternatives?: ParsedMessage["intent"][];
  /** Why the case exists, for regressions taken from a real conversation. Ignored by the eval. */
  note?: string;
  reviewed: boolean;
};

type Intent = ParsedMessage["intent"];

/**
 * replace_sets has several right spellings: one group "3 × 12x50" or three single sets, and a null exercise that means
 * the one in progress. Both sides are compared in one shape: single sets, named exercise.
 */
function canonical(intent: Intent, context: ParserContext): Intent {
  // log_sets likewise: "8 reps × 30 kg" written twice may come back as one group of 2 sets or two single sets.
  if (intent.type === "log_sets") {
    // Except when the grouping changes what the bot does: a single group of several sets, with sets already logged in
    // the workout, may ask "more or total?" (addOrTotal in lib/bot/intents.ts), while the same sets one by one never do.
    const [only] = intent.groups;
    if (intent.groups.length === 1 && only.sets > 1 && context.sessionSets.length > 0) return intent;
    return { ...intent, groups: intent.groups.flatMap((g) => (g.set_number === null ? Array.from({ length: g.sets }, () => ({ ...g, sets: 1 })) : [g])) };
  }
  if (intent.type !== "replace_sets") return intent;
  return {
    ...intent,
    exercise: intent.exercise ?? context.sessionSets.at(-1)?.exercise ?? null,
    groups: intent.groups.flatMap((g) => Array.from({ length: g.sets }, () => ({ ...g, sets: 1 }))),
  };
}

/** The model's intent matches the expected one, or one of the accepted alternatives. */
export function matchesCase(got: Intent, c: GoldenCase) {
  return [c.expected, ...(c.alternatives ?? [])].some((want) => sameValue(canonical(got, c.context), canonical(want, c.context)));
}

export const EMPTY_CONTEXT: ParserContext = { routine: [], today: null, sessionSets: [], history: [], onboarding: false };

/** Structural equality where exercise names compare as the matcher would read them (case, accents, spacing). */
export function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a === "string" && typeof b === "string") return normalize(a) === normalize(b);
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameValue(x, b[i]));
  if (a && b && typeof a === "object" && typeof b === "object") {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].every((k) => sameValue((a as Record<string, unknown>)[k] ?? null, (b as Record<string, unknown>)[k] ?? null));
  }
  return a === b;
}
