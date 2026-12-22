import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db/client", () => ({ db: {}, subscriptions: {}, users: {} }));

const { hasAccess } = await import("@/lib/services/access");

const NOW = new Date("2026-12-22T12:00:00Z").getTime();
const DAY = 86_400_000;
const at = (offsetMs: number) => new Date(NOW + offsetMs);

describe("hasAccess com teste grátis", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  it("trialing dentro do prazo tem acesso; depois do fim, não", () => {
    expect(hasAccess({ status: "trialing", currentPeriodStart: at(-10 * DAY), currentPeriodEnd: at(4 * DAY), trialEnd: at(4 * DAY) })).toBe(true);
    expect(hasAccess({ status: "trialing", currentPeriodStart: at(-15 * DAY), currentPeriodEnd: at(-DAY), trialEnd: at(-DAY) })).toBe(false);
  });

  it("past_due no primeiro período depois do teste (a 1ª cobrança falhou) não tem acesso, nem dentro dos 7 dias", () => {
    const trialEnd = at(-DAY);
    expect(hasAccess({ status: "past_due", currentPeriodStart: trialEnd, currentPeriodEnd: at(29 * DAY), trialEnd })).toBe(false);
    expect(hasAccess({ status: "past_due", currentPeriodStart: at(-60_000), currentPeriodEnd: at(30 * DAY), trialEnd: at(-60_000) })).toBe(false);
  });

  it("past_due numa renovação seguinte ainda tem os 7 dias de carência", () => {
    const trialEnd = at(-32 * DAY);
    expect(hasAccess({ status: "past_due", currentPeriodStart: at(-2 * DAY), currentPeriodEnd: at(28 * DAY), trialEnd })).toBe(true);
    expect(hasAccess({ status: "past_due", currentPeriodStart: at(-8 * DAY), currentPeriodEnd: at(22 * DAY), trialEnd })).toBe(false);
  });

  it("past_due sem teste (trialEnd nulo) segue a carência de sempre", () => {
    expect(hasAccess({ status: "past_due", currentPeriodStart: at(-2 * DAY), currentPeriodEnd: at(28 * DAY), trialEnd: null })).toBe(true);
  });

  it("cortesia continua com acesso mesmo com a 1ª cobrança recusada", () => {
    const trialEnd = at(-DAY);
    expect(hasAccess({ status: "past_due", currentPeriodStart: trialEnd, currentPeriodEnd: at(29 * DAY), trialEnd }, true)).toBe(true);
  });
});
