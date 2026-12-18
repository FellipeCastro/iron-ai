import { and, eq, sql } from "drizzle-orm";
import { db, deletedClerkUsers, users } from "@/db/client";
import { deleteStripeCustomerById } from "@/lib/stripe-customer";

// Kept free of Next/Clerk/server-only imports: used by the account deletion action and by the Trigger.dev
// worker (clerk-user-deleted).

/** Stripe refused to delete the customer: nothing was deleted, so the caller can retry. */
export class BillingDeletionError extends Error {
  constructor(cause: unknown) {
    super(`Could not delete the Stripe customer: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
  }
}

// The customer id is written once per user, so the second attempt already finds it settled.
const MAX_DELETE_ATTEMPTS = 3;

export type AccountToDelete = { id: string; clerkId: string; stripeCustomerId: string | null };

/**
 * Deletes the Stripe customer, which cancels its subscriptions: nobody keeps being charged for an account that is
 * going away. Idempotent: a customer that is already gone counts as done. Throws BillingDeletionError otherwise.
 */
export async function deleteBilling(user: Pick<AccountToDelete, "stripeCustomerId">) {
  if (!user.stripeCustomerId) return;
  try {
    await deleteStripeCustomerById(user.stripeCustomerId);
  } catch (err) {
    throw new BillingDeletionError(err);
  }
}

/**
 * Hard delete of the user's data (every user-owned table cascades from `users`), together with the marker that
 * keeps a late Clerk webhook or a stale session from recreating the row. Idempotent.
 *
 * `user.stripeCustomerId` is the customer deleteBilling already removed. A Checkout opened meanwhile in another tab
 * may have saved a new one, so the row is only deleted while it still holds that id; otherwise the new customer is
 * deleted first (BillingDeletionError if Stripe fails: the row stays, with the id a retry needs).
 */
export async function deleteUserData(user: AccountToDelete) {
  let deletedCustomer = user.stripeCustomerId;
  for (let attempt = 0; attempt < MAX_DELETE_ATTEMPTS; attempt++) {
    const [, deleted] = await db.batch([
      db.insert(deletedClerkUsers).values({ clerkId: user.clerkId }).onConflictDoNothing(),
      db
        .delete(users)
        .where(and(eq(users.id, user.id), sql`${users.stripeCustomerId} is not distinct from ${deletedCustomer}::text`))
        .returning({ id: users.id }),
    ]);
    if (deleted.length > 0) return;
    const current = await db.query.users.findFirst({ where: eq(users.id, user.id), columns: { stripeCustomerId: true } });
    if (!current) return; // another attempt deleted it
    await deleteBilling(current);
    deletedCustomer = current.stripeCustomerId;
  }
  throw new Error("Could not delete the user: its Stripe customer kept changing");
}

/** Records a Clerk id as deleted when there is no row to delete (user.deleted arrived before user.created). */
export const markClerkUserDeleted = (clerkId: string) => db.insert(deletedClerkUsers).values({ clerkId }).onConflictDoNothing();

/**
 * Billing first, then the data: if Stripe fails, the user row (and the customer id needed for the retry) is still
 * there. Used by the Clerk webhook, where the login is already gone. The action orders it differently (see
 * deleteAccountAction): it removes the login between the two steps.
 */
export async function deleteAccount(user: AccountToDelete) {
  await deleteBilling(user);
  await deleteUserData(user);
}
