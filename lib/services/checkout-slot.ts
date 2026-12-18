import { and, eq, isNull, or, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { checkoutSlots, db } from "@/db/client";

// The per-user checkout lock (one `checkout_slots` row per user): who may open a Checkout Session now, and which
// Stripe idempotency key it uses. What happens while holding it is in lib/services/billing.ts.

/** Another checkout of the same user is still running (another tab) and did not finish while this one waited. */
export class CheckoutInProgressError extends Error {
  constructor() {
    super("Another checkout of this user is still in progress");
    this.name = "CheckoutInProgressError";
  }
}

// A lease older than this belongs to a request that died (or hangs): another one may take it over. The Stripe key is
// the generation, not the lease, so a takeover while the old holder is still alive cannot open a second Session.
const CHECKOUT_LEASE = sql`interval '30 seconds'`;
const CHECKOUT_WAIT_MS = 10_000;
const CHECKOUT_POLL_MS = 150;

export type CheckoutSlot = { token: string; generation: number; sessionId: string | null };

/** Takes the user's checkout lease, waiting while another request holds it. */
export async function acquireCheckoutSlot(userId: string): Promise<CheckoutSlot> {
  const deadline = Date.now() + CHECKOUT_WAIT_MS;
  for (;;) {
    const token = randomUUID();
    const [slot] = await db
      .insert(checkoutSlots)
      .values({ userId, leaseToken: token, leasedAt: sql`now()` })
      .onConflictDoUpdate({
        target: checkoutSlots.userId,
        set: { leaseToken: token, leasedAt: sql`now()` },
        setWhere: or(isNull(checkoutSlots.leaseToken), sql`${checkoutSlots.leasedAt} < now() - ${CHECKOUT_LEASE}`),
      })
      .returning({ generation: checkoutSlots.generation, sessionId: checkoutSlots.sessionId });
    if (slot) return { token, ...slot };
    if (Date.now() > deadline) throw new CheckoutInProgressError();
    await new Promise((resolve) => setTimeout(resolve, CHECKOUT_POLL_MS));
  }
}

const heldBy = (userId: string, token: string) => and(eq(checkoutSlots.userId, userId), eq(checkoutSlots.leaseToken, token));

/**
 * Moves to a fresh Stripe key. Only called once no Session of the current generation is open any more. Throws if the
 * lease was taken over meanwhile: the new holder decides, and this request must not create anything.
 */
export async function advanceGeneration(userId: string, slot: CheckoutSlot) {
  const [row] = await db
    .update(checkoutSlots)
    .set({ generation: sql`${checkoutSlots.generation} + 1`, sessionId: null, leasedAt: sql`now()` })
    .where(heldBy(userId, slot.token))
    .returning({ generation: checkoutSlots.generation });
  if (!row) throw new CheckoutInProgressError();
  slot.generation = row.generation;
  slot.sessionId = null;
}

/**
 * Records the Session opened under the current generation and frees the lease. Returns false when the lease was
 * taken over meanwhile (nothing is written: the new holder saw, or shares the key of, this Session) or the write failed.
 */
export async function releaseCheckoutSlot(userId: string, slot: CheckoutSlot, sessionId: string | null) {
  try {
    const released = await db
      .update(checkoutSlots)
      .set({ leaseToken: null, leasedAt: null, ...(sessionId ? { sessionId } : {}) })
      .where(heldBy(userId, slot.token))
      .returning({ userId: checkoutSlots.userId });
    return released.length > 0;
  } catch {
    return false; // an unreleased lease only delays the next attempt until it is stale
  }
}
