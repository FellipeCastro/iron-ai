// Cart recovery: which reminder e-mail a signed-up user who never subscribed is due. Pure: the caller passes the
// account age (now − created_at) and the steps already sent. A thin view over the generic sequence engine.

import { dueSequenceStep, SEQUENCES } from "./email-sequences";

export type CartStep = 1 | 2 | 3;

const timing = SEQUENCES.cart;

/** Delay after sign-up for each step, in order. */
export const CART_STEP_DELAYS: Record<CartStep, number> = { 1: timing.delays[0], 2: timing.delays[1], 3: timing.delays[2] };

/** Accounts older than this are no longer e-mailed. */
export const CART_MAX_AGE_MS = timing.maxAgeMs;

/** Youngest account age that can be due anything (the first step's delay). */
export const CART_MIN_AGE_MS = CART_STEP_DELAYS[1];

/**
 * The step to send now, or null. The due step is the last one whose delay has passed; it is sent only when neither
 * it nor a later step went out. Missed steps (a stopped cron, an old lead) are skipped, never sent in a burst.
 */
export const dueStep = (ageMs: number, sentSteps: readonly number[]) => dueSequenceStep(timing, ageMs, sentSteps) as CartStep | null;

export const cartKind = (step: CartStep) => `cart_${step}` as const;
export type CartKind = ReturnType<typeof cartKind>;

/** "cart_2" → 2; null for any other kind. */
export function stepOfKind(kind: string): CartStep | null {
  const m = /^cart_([123])$/.exec(kind);
  return m ? (Number(m[1]) as CartStep) : null;
}
