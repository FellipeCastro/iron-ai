import { describe, expect, it } from "vitest";
import { applyWrittenName, groundSetNumbers, numbersGrounded, numbersIn, writtenName } from "@/lib/ai/grounding";
import type { ParsedMessage } from "@/lib/ai/schemas";
import type { MatchCandidate } from "@/lib/engine/match";

const pool: MatchCandidate[] = [
  { id: "supino", name: "Supino reto com barra", aliases: ["supino"], priority: 4 },
  { id: "peck", name: "Crucifixo na máquina (peck deck)", aliases: ["crucifixo", "peck deck"], priority: 2 },
  { id: "rosca", name: "Rosca direta", aliases: ["rosca"], priority: 0 },
];

type Group = { exercise: string; exercise_named: boolean; weight_kg: number | null; reps: number; sets: number; set_number: number | null };
const log = (...groups: Group[]): ParsedMessage => ({ intent: { type: "log_sets", groups }, confidence: 0.9 });
const g = (exercise: string, reps: number, weight_kg: number | null, extra: Partial<Group> = {}): Group => ({
  exercise,
  exercise_named: true,
  weight_kg,
  reps,
  sets: 1,
  set_number: null,
  ...extra,
});

describe("numbersIn", () => {
  it("reads digits, decimal commas and number words", () => {
    expect([...numbersIn("supino 3x10 com 22,5kg")]).toEqual([3, 10, 22.5]);
    expect(numbersIn("duas séries de dez com vinte quilos")).toEqual(new Set([2, 10, 20]));
  });
});

describe("numbersGrounded", () => {
  it("rejects a number the user never wrote (the 6x55kg crucifixo case)", () => {
    const hallucinated = log(g("crucifixo", 6, 55), g("Supino reto com barra", 55, 60, { exercise_named: false }));
    expect(numbersGrounded(hallucinated, "6x55kg crucifixo")).toBe(false);
  });

  it("accepts what the user wrote, including sets, null loads and spoken numbers", () => {
    expect(numbersGrounded(log(g("crucifixo", 6, 55)), "6x55kg crucifixo")).toBe(true);
    expect(numbersGrounded(log(g("supino", 10, 20, { sets: 3 })), "supino 3x10 20kg")).toBe(true);
    expect(numbersGrounded(log(g("supino", 9, null, { exercise_named: false })), "fiz mais uma de 9")).toBe(true);
    expect(numbersGrounded(log(g("supino", 10, 20, { sets: 2 })), "supino duas séries de dez com vinte quilos")).toBe(true);
  });

  it("accepts identical lines of a list merged into one group (the whole-workout message)", () => {
    const list = "• Supino reto com barra:\n  8 reps × 30 kg\n  8 reps × 30 kg\n• Tríceps na polia (barra):\n  8 reps × 30 kg\n  8 reps × 30 kg";
    expect(numbersGrounded(log(g("supino", 8, 30, { sets: 2 }), g("triceps", 8, 30, { sets: 2 })), list)).toBe(true);
    expect(numbersGrounded(log(g("supino", 8, 30), g("supino", 8, 30), g("triceps", 8, 30, { sets: 2 })), list)).toBe(true);
  });

  it("still rejects a merged set count with more sets than the lines written", () => {
    const list = "Supino:\n8 reps × 30 kg\n8 reps × 30 kg";
    expect(numbersGrounded(log(g("supino", 8, 30, { sets: 3 })), list)).toBe(false);
    expect(numbersGrounded(log(g("supino", 10, 20, { sets: 2 })), "supino 10 reps 20kg")).toBe(false);
  });

  it("does not count the load as a second set entry when it equals the reps", () => {
    expect(numbersGrounded(log(g("supino", 10, 10, { sets: 2 })), "supino 10 reps 10kg")).toBe(false);
    expect(numbersGrounded(log(g("supino", 10, 10, { sets: 2 })), "supino 10 reps 10kg\nsupino 10 reps 10kg")).toBe(true);
  });

  it("counts merged sets only from the entries under the same exercise", () => {
    const list = "Supino:\n8 reps × 30 kg\n8 reps × 30 kg\nTríceps:\n8 reps × 30 kg\n8 reps × 30 kg";
    expect(numbersGrounded(log(g("supino", 8, 30, { sets: 3 }), g("triceps", 8, 30)), list)).toBe(false);
    expect(numbersGrounded(log(g("supino", 8, 30, { sets: 2 }), g("triceps", 8, 30, { sets: 2 })), list)).toBe(true);
  });

  it("does not check loads converted from pounds", () => {
    expect(numbersGrounded(log(g("supino", 10, 22.7)), "supino 10 reps 50 lb")).toBe(true);
  });

  it("checks corrections but not the set number", () => {
    const correction = (weight_kg: number | null, reps: number | null): ParsedMessage => ({
      intent: { type: "correct_set", exercise: null, set_number: 2, weight_kg, reps },
      confidence: 0.9,
    });
    expect(numbersGrounded(correction(60, 11), "Na segunda série foram 11x60kg")).toBe(true);
    expect(numbersGrounded(correction(70, 11), "Na segunda série foram 11x60kg")).toBe(false);
  });

  it("ignores intents without numbers", () => {
    expect(numbersGrounded({ intent: { type: "finish_workout" }, confidence: 1 }, "terminei")).toBe(true);
  });
});

describe("writtenName", () => {
  it("keeps only the words that can be an exercise name", () => {
    expect(writtenName("6x55kg crucifixo")).toBe("crucifixo");
    expect(writtenName("10 reps com 20kg no supino")).toBe("supino");
    expect(writtenName("fiz mais uma de 9")).toBeNull();
    expect(writtenName("agora 12 com 35")).toBeNull();
    expect(writtenName("boa, terminei o supino, agora fiz 10 com 20 no crucifixo da maquina")).toBeNull();
  });
});

describe("applyWrittenName", () => {
  it("uses the exercise written in the message over the one inferred from the conversation", () => {
    const parsed = log(g("Supino reto com barra", 6, 55, { exercise_named: false }));
    expect(applyWrittenName(parsed, "6x55kg crucifixo", pool).intent).toEqual({
      type: "log_sets",
      groups: [g("crucifixo", 6, 55)],
    });
  });

  it("leaves nameless messages and unresolved names alone", () => {
    const nameless = log(g("Supino reto com barra", 9, null, { exercise_named: false }));
    expect(applyWrittenName(nameless, "mais uma de 9", pool)).toBe(nameless);
    expect(applyWrittenName(nameless, "9 no leg press", pool)).toBe(nameless);
  });
});

describe("replace_sets e número da série", () => {
  const replace = (groups: { weight_kg: number | null; reps: number; sets: number }[]): ParsedMessage => ({
    intent: { type: "replace_sets", exercise: null, groups },
    confidence: 0.9,
  });
  const earlier = { userTexts: ["A primeira foi 12 40kg"], logged: [50, 12], loggedCount: 3 };

  it("aceita números desta mensagem, de mensagens anteriores do usuário ou já registrados", () => {
    expect(numbersGrounded(replace([{ weight_kg: 50, reps: 12, sets: 3 }]), "na vdd foi puxada 12 reps 50kg 3 series")).toBe(true);
    expect(numbersGrounded(replace([{ weight_kg: 40, reps: 12, sets: 1 }, { weight_kg: 50, reps: 12, sets: 2 }]), "é a terceira série", earlier)).toBe(true);
  });

  it("recusa carga que o usuário nunca disse, e mais séries do que as ditas ou registradas", () => {
    expect(numbersGrounded(replace([{ weight_kg: 60, reps: 12, sets: 1 }]), "é a terceira série", earlier)).toBe(false);
    expect(numbersGrounded(replace([{ weight_kg: 50, reps: 12, sets: 5 }]), "é a terceira série", earlier)).toBe(false);
  });

  it("ordinais por extenso contam como números ditos", () => {
    expect(numbersIn("é a terceira série")).toContain(3);
  });

  it("groundSetNumbers descarta posição que o usuário não disse e mantém a dita", () => {
    const said = log(g("puxada", 12, 50, { set_number: 3 }));
    expect(groundSetNumbers(said, "3serie 12reps com 50kg")).toEqual(said);
    const invented = groundSetNumbers(log(g("puxada", 12, 50, { set_number: 4 })), "puxada 12reps com 50kg");
    expect(invented.intent.type === "log_sets" && invented.intent.groups[0].set_number).toBeNull();
  });

  it("ordinais não viram nome de exercício", () => {
    expect(writtenName("terceira serie 12 reps")).toBeNull();
  });
});
