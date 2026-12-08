// Cart recovery: which reminder e-mail a signed-up user who never subscribed is due. Pure: the caller passes the
// account age (now − created_at) and the steps already sent.

export type CartStep = 1 | 2 | 3;

const HOUR = 3_600_000;

/** Delay after sign-up for each step, in order. */
export const CART_STEP_DELAYS: Record<CartStep, number> = { 1: HOUR, 2: 24 * HOUR, 3: 72 * HOUR };

/** Accounts older than this are no longer e-mailed. */
export const CART_MAX_AGE_MS = 30 * 24 * HOUR;

/** Youngest account age that can be due anything (the first step's delay). */
export const CART_MIN_AGE_MS = CART_STEP_DELAYS[1];

const STEPS: CartStep[] = [1, 2, 3];

/**
 * The step to send now, or null. The due step is the last one whose delay has passed; it is sent only when neither
 * it nor a later step went out. Missed steps (a stopped cron, an old lead) are skipped, never sent in a burst.
 */
export function dueStep(ageMs: number, sentSteps: readonly number[]): CartStep | null {
  if (ageMs > CART_MAX_AGE_MS) return null;
  const due = STEPS.filter((s) => ageMs >= CART_STEP_DELAYS[s]).at(-1);
  if (!due) return null;
  return sentSteps.some((s) => s >= due) ? null : due;
}

export const cartKind = (step: CartStep) => `cart_${step}` as const;
export type CartKind = ReturnType<typeof cartKind>;

/** "cart_2" → 2; null for any other kind. */
export function stepOfKind(kind: string): CartStep | null {
  const m = /^cart_([123])$/.exec(kind);
  return m ? (Number(m[1]) as CartStep) : null;
}
