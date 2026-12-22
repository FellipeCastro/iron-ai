// One-off win-back campaign (Dec 2026/Jan 2027) for every lead who signed up and never subscribed: which copy each one
// gets and when a step may go out. Pure: the caller passes the clock and the lead's cart-recovery history.

import { SEQUENCES } from "./email-sequences";

/** 1 = question, 2 = 7-day free offer, 3 = closing. */
export type WinbackStep = 1 | 2 | 3;

/** "farewell": already got cart_3, which says it is the last one, so the first e-mail owns up to it. "fresh": everyone else. */
export type WinbackGroup = "fresh" | "farewell";

export type CartLogRow = { step: number; status: "pending" | "sent" | "skipped" };

/** When each step may be sent (end exclusive). Step 2 closes before its "até quarta, 6/1" deadline. */
const WINDOWS: Record<WinbackStep, readonly [number, number]> = {
  1: [Date.parse("2026-12-22T00:00:00-03:00"), Date.parse("2026-12-30T00:00:00-03:00")],
  2: [Date.parse("2027-01-04T00:00:00-03:00"), Date.parse("2027-01-06T00:00:00-03:00")],
  3: [Date.parse("2027-01-07T00:00:00-03:00"), Date.parse("2027-01-10T00:00:00-03:00")],
};

export const winbackWindowOpen = (step: WinbackStep, now: number) => now >= WINDOWS[step][0] && now < WINDOWS[step][1];

/** Every lead gets every step, in the automatic cart recovery or not: the history only picks the copy. */
export const winbackGroup = (cart: readonly CartLogRow[]): WinbackGroup =>
  cart.some((r) => r.step === 3 && r.status === "sent") ? "farewell" : "fresh";

/** Clock start that makes the sequence engine pick exactly `step` at `now`: the campaign's steps are started by hand. */
export const winbackSince = (step: WinbackStep, now: number) => now - SEQUENCES.winback.delays[step - 1];
