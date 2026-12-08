import { describe, expect, it } from "vitest";
import { cartKind, dueStep, stepOfKind } from "@/lib/engine/cart-recovery";

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe("dueStep", () => {
  it("sends nothing before the first hour", () => {
    expect(dueStep(30 * MIN, [])).toBeNull();
  });

  it("is the last step whose delay has passed", () => {
    expect(dueStep(HOUR, [])).toBe(1);
    expect(dueStep(2 * HOUR, [])).toBe(1);
    expect(dueStep(25 * HOUR, [1])).toBe(2);
    expect(dueStep(80 * HOUR, [1, 2])).toBe(3);
  });

  it("does not resend a step already sent", () => {
    expect(dueStep(2 * HOUR, [1])).toBeNull();
    expect(dueStep(25 * HOUR, [1, 2])).toBeNull();
    expect(dueStep(80 * HOUR, [1, 2, 3])).toBeNull();
  });

  it("skips missed steps instead of sending them in a burst", () => {
    // Cron stopped for a day: step 1 never went out, only step 2 is sent.
    expect(dueStep(25 * HOUR, [])).toBe(2);
    // Old lead (10 days, nothing sent): only the last step.
    expect(dueStep(10 * DAY, [])).toBe(3);
    expect(dueStep(80 * HOUR, [1])).toBe(3);
  });

  it("never goes back to an earlier step once a later one was sent", () => {
    expect(dueStep(80 * HOUR, [3])).toBeNull();
    expect(dueStep(25 * HOUR, [2])).toBeNull();
  });

  it("sends nothing when a later step than the due one was recorded", () => {
    expect(dueStep(2 * HOUR, [3])).toBeNull();
    expect(dueStep(25 * HOUR, [3])).toBeNull();
  });

  it("stops after 30 days", () => {
    expect(dueStep(30 * DAY, [])).toBe(3);
    expect(dueStep(31 * DAY, [])).toBeNull();
  });
});

describe("cart kinds", () => {
  it("round-trips the step", () => {
    expect(cartKind(2)).toBe("cart_2");
    expect(stepOfKind("cart_3")).toBe(3);
    expect(stepOfKind("week")).toBeNull();
  });
});
