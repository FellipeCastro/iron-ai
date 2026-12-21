// Automatic e-mail sequences: which step is due. Pure: the caller passes the time since the sequence's clock started
// (sign-up, subscription start, last workout, unpaid period start) and the steps already sent for that episode.

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

export type SequenceName = "cart" | "activation" | "inactive" | "payment" | "winback";

export type SequenceTiming = {
  /** Delay after the clock starts for each step, in order (step 1 = delays[0]). */
  delays: readonly number[];
  /** Past this age nothing is sent any more. */
  maxAgeMs: number;
};

export const SEQUENCES: Record<SequenceName, SequenceTiming> = {
  // Signed up, never subscribed (counted from sign-up).
  cart: { delays: [HOUR, 24 * HOUR, 72 * HOUR], maxAgeMs: 30 * DAY },
  // Subscribed, Telegram never linked (counted from the subscription start).
  activation: { delays: [HOUR, 24 * HOUR, 72 * HOUR], maxAgeMs: 30 * DAY },
  // Linked and subscribed, no workout (counted from the last workout, or from linking when there is none).
  inactive: { delays: [7 * DAY, 14 * DAY, 21 * DAY], maxAgeMs: 30 * DAY },
  // Renewal failed (counted from the start of the unpaid period). Ends with the past_due grace (lib/services/access.ts).
  payment: { delays: [0, 4 * DAY], maxAgeMs: 7 * DAY },
  // One-off campaign for old leads, each step started by hand (lib/engine/winback.ts): 22/12, 4/1 and 7/1.
  winback: { delays: [0, 13 * DAY, 16 * DAY], maxAgeMs: 30 * DAY },
};

/**
 * The step to send now (1-based), or null. The due step is the last one whose delay has passed; it is sent only when
 * neither it nor a later step went out. Missed steps (a stopped cron, an old episode) are skipped, never sent in a burst.
 */
export function dueSequenceStep({ delays, maxAgeMs }: SequenceTiming, ageMs: number, sentSteps: readonly number[]): number | null {
  if (ageMs < 0 || ageMs > maxAgeMs) return null;
  let due = 0;
  delays.forEach((delay, i) => {
    if (ageMs >= delay) due = i + 1;
  });
  if (due === 0) return null;
  return sentSteps.some((s) => s >= due) ? null : due;
}

export const sequenceKind = (name: SequenceName, step: number) => `${name}_${step}`;

/** "inactive_2" → 2 when it belongs to `name`; null for any other kind. */
export function sequenceStepOfKind(name: SequenceName, kind: string): number | null {
  const m = new RegExp(`^${name}_(\\d+)$`).exec(kind);
  return m ? Number(m[1]) : null;
}

/** Every kind a sequence can write to email_log. */
export const sequenceKinds = (name: SequenceName) => SEQUENCES[name].delays.map((_, i) => sequenceKind(name, i + 1));
