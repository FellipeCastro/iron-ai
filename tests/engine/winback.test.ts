import { describe, expect, it } from "vitest";
import { dueSequenceStep, SEQUENCES } from "@/lib/engine/email-sequences";
import { type CartLogRow, winbackGroup, winbackReceives, winbackSince, winbackWindowOpen } from "@/lib/engine/winback";

const DAY = 86_400_000;
const NOW = Date.parse("2026-12-22T12:00:00-03:00");
const old = NOW - 60 * DAY;
const recent = NOW - 5 * DAY;
const row = (step: number, status: CartLogRow["status"], claimedAt = NOW - 10 * DAY): CartLogRow => ({ step, status, claimedAt });

describe("winbackGroup", () => {
  it("is fresh when nothing reached the lead and the automatic sequence is over", () => {
    expect(winbackGroup([], old, NOW)).toBe("fresh");
    expect(winbackGroup([row(3, "skipped")], recent, NOW)).toBe("fresh");
    expect(winbackGroup([row(2, "skipped")], recent, NOW)).toBe("fresh");
    expect(winbackGroup([row(1, "skipped", NOW - 31 * DAY)], old, NOW)).toBe("fresh");
  });

  it("is farewell once cart_3 was sent", () => {
    expect(winbackGroup([row(1, "sent"), row(3, "sent")], recent, NOW)).toBe("farewell");
  });

  it("leaves alone leads the automatic sequence covers or partly reached", () => {
    expect(winbackGroup([], recent, NOW)).toBeNull();
    expect(winbackGroup([row(1, "skipped")], old, NOW)).toBeNull();
    expect(winbackGroup([row(1, "sent")], old, NOW)).toBeNull();
    expect(winbackGroup([row(3, "pending")], old, NOW)).toBeNull();
  });
});

it("sends only the offer to who was told it was over", () => {
  expect(([1, 2, 3] as const).map((s) => winbackReceives("farewell", s))).toEqual([false, true, false]);
  expect(([1, 2, 3] as const).map((s) => winbackReceives("fresh", s))).toEqual([true, true, true]);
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
