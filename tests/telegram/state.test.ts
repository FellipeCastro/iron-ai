import { describe, expect, it } from "vitest";
import { readChatState } from "@/lib/telegram/state";

describe("readChatState", () => {
  it("um passo salvo em formato antigo é descartado sem perder o dia escolhido", () => {
    const now = Date.now();
    const raw = {
      // log_sets salvo antes de existir set_number
      pending: { kind: "confirm", id: "a1", at: now, intent: { type: "log_sets", groups: [{ exercise: "supino", exercise_named: true, weight_kg: 20, reps: 10, sets: 1 }] }, overrides: {} },
      dayOverride: { letter: "B", at: now },
    };
    expect(readChatState(raw, now)).toEqual({ pending: null, dayOverride: { letter: "B", at: now } });
  });

  it("aceita o passo 'choice' com as duas leituras da mensagem", () => {
    const now = Date.now();
    const log = { type: "log_sets", groups: [{ exercise: "puxada", exercise_named: true, weight_kg: 50, reps: 12, sets: 3, set_number: null }] };
    const total = { type: "replace_sets", exercise: "puxada", groups: [{ weight_kg: 50, reps: 12, sets: 3 }] };
    const raw = { pending: { kind: "choice", id: "c1", at: now, options: [{ intent: log, overrides: { g0: "x" } }, { intent: total, overrides: { x: "x" } }] } };
    expect(readChatState(raw, now).pending).toMatchObject({ kind: "choice", id: "c1" });
  });
});
