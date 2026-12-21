// One-off win-back campaign (Dec 2026/Jan 2027) for leads who signed up and never subscribed: who gets each step and
// when a step may go out. Pure: the caller passes the clock and the lead's cart-recovery history.

import { CART_MAX_AGE_MS } from "./cart-recovery";
import { SEQUENCES } from "./email-sequences";

/** 1 = question, 2 = 7-day free offer, 3 = closing. */
export type WinbackStep = 1 | 2 | 3;

/** "fresh": no recovery e-mail ever reached them. "farewell": already got cart_3, which says it is the last one. */
export type WinbackGroup = "fresh" | "farewell";

export type CartLogRow = { step: number; status: "pending" | "sent" | "skipped"; claimedAt: number };

/** Only accounts created before the campaign take part; later sign-ups have the automatic cart recovery. */
export const WINBACK_SIGNUP_BEFORE = Date.parse("2026-12-22T00:00:00-03:00");

/** When each step may be sent (end exclusive). Step 2 closes before its "até quarta, 6/1" deadline. */
const WINDOWS: Record<WinbackStep, readonly [number, number]> = {
  1: [Date.parse("2026-12-22T00:00:00-03:00"), Date.parse("2026-12-30T00:00:00-03:00")],
  2: [Date.parse("2027-01-04T00:00:00-03:00"), Date.parse("2027-01-06T00:00:00-03:00")],
  3: [Date.parse("2027-01-07T00:00:00-03:00"), Date.parse("2027-01-10T00:00:00-03:00")],
};

export const winbackWindowOpen = (step: WinbackStep, now: number) => now >= WINDOWS[step][0] && now < WINDOWS[step][1];

/** The lead's group, or null while the automatic cart recovery still covers them or already partly reached them. */
export function winbackGroup(cart: readonly CartLogRow[], createdAt: number, now: number): WinbackGroup | null {
  if (cart.some((r) => r.step === 3 && r.status === "sent")) return "farewell";
  if (cart.some((r) => r.status !== "skipped")) return null;
  // Nothing reached them. Is the automatic sequence over? A skipped cart_3, or a cart_2 without cart_1, ends it.
  const first = cart.find((r) => r.step === 1);
  if (cart.some((r) => r.step === 3) || (cart.length > 0 && !first)) return "fresh";
  return now - (first?.claimedAt ?? createdAt) > CART_MAX_AGE_MS ? "fresh" : null;
}

/** People told "this is the last e-mail" get the offer only. */
export const winbackReceives = (group: WinbackGroup, step: WinbackStep) => group === "fresh" || step === 2;

/** Clock start that makes the sequence engine pick exactly `step` at `now`: the campaign's steps are started by hand. */
export const winbackSince = (step: WinbackStep, now: number) => now - SEQUENCES.winback.delays[step - 1];
