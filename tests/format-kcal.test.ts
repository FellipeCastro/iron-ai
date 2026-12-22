import { describe, expect, it } from "vitest";
import { formatKcal } from "@/lib/format";

describe("formatKcal", () => {
  it("marks an estimate with ~", () => {
    expect(formatKcal(107.4)).toBe("~107 kcal");
    expect(formatKcal(1234)).toBe("~1.234 kcal");
  });

  it("drops the ~ when the value rounds to zero", () => {
    expect(formatKcal(0)).toBe("0 kcal");
    expect(formatKcal(0.4)).toBe("0 kcal");
    expect(formatKcal(0, { compact: true })).toBe("0 kcal");
  });

  it("compact notation for large values", () => {
    // Intl puts a non-breaking space before "mil".
    expect(formatKcal(1234, { compact: true })).toBe("~1,2\u00a0mil kcal");
    expect(formatKcal(240, { compact: true })).toBe("~240 kcal");
  });
});
