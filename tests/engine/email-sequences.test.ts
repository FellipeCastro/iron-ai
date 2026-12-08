import { describe, expect, it } from "vitest";
import { dueSequenceStep, SEQUENCES, sequenceKind, sequenceKinds, sequenceStepOfKind } from "@/lib/engine/email-sequences";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

describe("dueSequenceStep", () => {
  it("activation: 1h, 24h, 72h after the subscription starts", () => {
    const t = SEQUENCES.activation;
    expect(dueSequenceStep(t, 30 * 60_000, [])).toBeNull();
    expect(dueSequenceStep(t, 2 * HOUR, [])).toBe(1);
    expect(dueSequenceStep(t, 25 * HOUR, [1])).toBe(2);
    expect(dueSequenceStep(t, 4 * DAY, [1, 2])).toBe(3);
    expect(dueSequenceStep(t, 31 * DAY, [])).toBeNull();
  });

  it("inactivity: 7, 14 and 21 days without a workout, nothing after 30", () => {
    const t = SEQUENCES.inactive;
    expect(dueSequenceStep(t, 6 * DAY, [])).toBeNull();
    expect(dueSequenceStep(t, 7 * DAY, [])).toBe(1);
    expect(dueSequenceStep(t, 15 * DAY, [1])).toBe(2);
    expect(dueSequenceStep(t, 22 * DAY, [1, 2])).toBe(3);
    expect(dueSequenceStep(t, 22 * DAY, [1, 2, 3])).toBeNull();
    expect(dueSequenceStep(t, 31 * DAY, [])).toBeNull();
  });

  it("payment: at once, again after 4 days, never past the 7-day grace", () => {
    const t = SEQUENCES.payment;
    expect(dueSequenceStep(t, 0, [])).toBe(1);
    expect(dueSequenceStep(t, 3 * DAY, [1])).toBeNull();
    expect(dueSequenceStep(t, 4 * DAY, [1])).toBe(2);
    expect(dueSequenceStep(t, 8 * DAY, [])).toBeNull();
  });

  it("skips missed steps instead of sending them in a burst, and never goes back", () => {
    expect(dueSequenceStep(SEQUENCES.inactive, 15 * DAY, [])).toBe(2);
    expect(dueSequenceStep(SEQUENCES.inactive, 8 * DAY, [2])).toBeNull();
  });

  it("a clock in the future sends nothing", () => {
    expect(dueSequenceStep(SEQUENCES.payment, -HOUR, [])).toBeNull();
  });
});

describe("kinds", () => {
  it("are <sequence>_<step> and parse back only for their own sequence", () => {
    expect(sequenceKind("inactive", 2)).toBe("inactive_2");
    expect(sequenceKinds("payment")).toEqual(["payment_1", "payment_2"]);
    expect(sequenceStepOfKind("inactive", "inactive_3")).toBe(3);
    expect(sequenceStepOfKind("inactive", "cart_3")).toBeNull();
  });
});
