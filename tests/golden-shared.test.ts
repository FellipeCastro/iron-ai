import { describe, expect, it } from "vitest";
import type { ParsedMessage } from "@/lib/ai/schemas";
import { EMPTY_CONTEXT, type GoldenCase, matchesCase } from "../scripts/golden-shared";

type Intent = ParsedMessage["intent"];
const group = (sets: number) => ({ exercise: "supino", exercise_named: true, weight_kg: 50, reps: 12, sets, set_number: null });
const grouped: Intent = { type: "log_sets", groups: [group(3)] };
const oneByOne: Intent = { type: "log_sets", groups: [group(1), group(1), group(1)] };
const golden = (expected: Intent, context = EMPTY_CONTEXT): GoldenCase => ({ text: "", context, expected, reviewed: true });

describe("matchesCase: log_sets agrupado ou série a série", () => {
  it("quando o treino não tem séries, então 3 séries num grupo ou uma a uma são o mesmo registro", () => {
    expect(matchesCase(oneByOne, golden(grouped))).toBe(true);
  });

  it("quando o treino já tem séries, então o grupo (que pode perguntar 'a mais ou total?') não vira séries soltas", () => {
    const context = { ...EMPTY_CONTEXT, sessionSets: [{ exercise: "Supino reto com barra", position: 1, weight: 50, reps: 12 }] };
    expect(matchesCase(oneByOne, golden(grouped, context))).toBe(false);
    expect(matchesCase(grouped, golden(grouped, context))).toBe(true);
  });
});
