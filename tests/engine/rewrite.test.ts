import { describe, expect, it } from "vitest";
import { planRewrite, type CurrentSet } from "@/lib/engine/rewrite";

const at = new Date("2026-12-01T10:00:00Z");
const set = (id: string, setPosition: number, weight: number, reps: number, isExtra = false): CurrentSet => ({ id, setPosition, weight, reps, isExtra, createdAt: at });

describe("planRewrite", () => {
  it("a conversa real: 7 séries de puxada (com duplicadas) viram exatamente as 3 ditas", () => {
    const current = [set("s1", 1, 40, 12), set("s2", 2, 50, 12), set("s3", 3, 50, 12, true), set("s4", 4, 50, 12, true), set("s5", 5, 50, 12, true), set("s6", 6, 50, 12, true), set("s7", 7, 50, 12, true)];
    const plan = planRewrite(current, [{ weight: 40, reps: 12 }, { weight: 50, reps: 12 }, { weight: 50, reps: 12 }], 3, 0);
    // 1ª e 2ª já estão certas; a 3ª deixa de ser extra (3 planejadas); da 4ª em diante sai.
    expect(plan.voids).toEqual(["s3", "s4", "s5", "s6", "s7"]);
    expect(plan.inserts).toEqual([{ position: 3, weight: 50, reps: 12, isExtra: false, supersedesId: "s3", createdAt: at }]);
  });

  it("corrige a 1ª e adiciona a que falta, mantendo a ordem", () => {
    const plan = planRewrite([set("s1", 1, 40, 12)], [{ weight: 40, reps: 10 }, { weight: 50, reps: 12 }], 3, 0);
    expect(plan.voids).toEqual(["s1"]);
    expect(plan.inserts).toEqual([
      { position: 1, weight: 40, reps: 10, isExtra: false, supersedesId: "s1", createdAt: at },
      { position: 2, weight: 50, reps: 12, isExtra: false, supersedesId: null, createdAt: null },
    ]);
  });

  it("renumera posições com buraco (série apagada antes)", () => {
    const plan = planRewrite([set("s1", 1, 40, 12), set("s3", 3, 50, 12)], [{ weight: 40, reps: 12 }, { weight: 50, reps: 12 }], null, 0);
    expect(plan.voids).toEqual(["s3"]);
    expect(plan.inserts).toEqual([{ position: 2, weight: 50, reps: 12, isExtra: false, supersedesId: "s3", createdAt: at }]);
  });

  it("carga não dita: usa a já registrada na posição, senão a anterior da lista, senão a de reserva", () => {
    const plan = planRewrite([set("s1", 1, 40, 12)], [{ weight: null, reps: 10 }, { weight: null, reps: 8 }], null, 30);
    expect(plan.target.map((t) => t.weight)).toEqual([40, 40]);
    expect(planRewrite([], [{ weight: null, reps: 10 }], null, 30).target[0].weight).toBe(30);
  });

  it("nada a mudar: nenhum void, nenhum insert", () => {
    const plan = planRewrite([set("s1", 1, 50, 12), set("s2", 2, 50, 12)], [{ weight: 50, reps: 12 }, { weight: 50, reps: 12 }], 3, 0);
    expect(plan).toMatchObject({ voids: [], inserts: [] });
  });

  it("exercício fora do dia (0 planejadas): tudo extra", () => {
    expect(planRewrite([], [{ weight: 50, reps: 12 }], 0, 0).target[0].isExtra).toBe(true);
  });
});
