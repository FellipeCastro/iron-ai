import { describe, expect, it } from "vitest";
import { dueSequenceStep, SEQUENCES } from "@/lib/engine/email-sequences";
import { type CartLogRow, winbackGroup, winbackSince, winbackWindowOpen } from "@/lib/engine/winback";

const NOW = Date.parse("2026-12-22T12:00:00-03:00");
const row = (step: number, status: CartLogRow["status"]): CartLogRow => ({ step, status });

describe("winbackGroup", () => {
  it("is fresh for every lead who never got cart_3, in the automatic recovery or not", () => {
    expect(winbackGroup([])).toBe("fresh");
    expect(winbackGroup([row(1, "sent")])).toBe("fresh");
    expect(winbackGroup([row(1, "sent"), row(2, "sent")])).toBe("fresh");
    expect(winbackGroup([row(3, "skipped")])).toBe("fresh");
    expect(winbackGroup([row(3, "pending")])).toBe("fresh");
  });

  it("is farewell once cart_3 was sent", () => {
    expect(winbackGroup([row(1, "sent"), row(3, "sent")])).toBe("farewell");
  });
});

it("opens each step only on its dates, in Brasília time", () => {
  expect(winbackWindowOpen(1, Date.parse("2026-12-21T23:59:59-03:00"))).toBe(false);
  expect(winbackWindowOpen(1, NOW)).toBe(true);
  expect(winbackWindowOpen(2, Date.parse("2027-01-05T23:59:59-03:00"))).toBe(true);
  expect(winbackWindowOpen(2, Date.parse("2027-01-06T00:00:00-03:00"))).toBe(false);
});

it("makes the sequence engine pick exactly the step started by hand", () => {
  for (const step of [1, 2, 3] as const) expect(dueSequenceStep(SEQUENCES.winback, NOW - winbackSince(step, NOW), [])).toBe(step);
});
