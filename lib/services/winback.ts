import { and, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { db, emailLog, subscriptions, users } from "@/db/client";
import { sequenceKinds, sequenceStepOfKind } from "@/lib/engine/email-sequences";
import { type CartLogRow, type WinbackGroup, winbackGroup, type WinbackStep } from "@/lib/engine/winback";

type EmailKind = (typeof emailLog.$inferSelect)["kind"];

export type WinbackLead = { userId: string; clerkId: string; group: WinbackGroup };

/** Every lead (never subscribed, not complimentary, not opted out), sent already or not: all of them get every step. */
export async function winbackLeads(where?: SQL): Promise<WinbackLead[]> {
  const rows = await db
    .select({ userId: users.id, clerkId: users.clerkId, kind: emailLog.kind, status: emailLog.status })
    .from(users)
    .leftJoin(subscriptions, eq(subscriptions.userId, users.id))
    .leftJoin(emailLog, and(eq(emailLog.userId, users.id), inArray(emailLog.kind, sequenceKinds("cart") as EmailKind[])))
    .where(and(eq(users.complimentary, false), isNull(users.marketingOptOutAt), isNull(subscriptions.userId), where))
    .orderBy(users.createdAt, users.id);

  const leads = new Map<string, { clerkId: string; cart: CartLogRow[] }>();
  for (const r of rows) {
    const lead = leads.get(r.userId) ?? { clerkId: r.clerkId, cart: [] };
    const cartStep = r.kind && sequenceStepOfKind("cart", r.kind);
    if (cartStep && r.status) lead.cart.push({ step: cartStep, status: r.status });
    leads.set(r.userId, lead);
  }
  return [...leads].map(([userId, { clerkId, cart }]) => ({ userId, clerkId, group: winbackGroup(cart) }));
}

/** Clerk ids that match no account: a typo in the exclusion list would otherwise e-mail someone who asked out. */
export async function unknownClerkIds(clerkIds: readonly string[]): Promise<string[]> {
  if (clerkIds.length === 0) return [];
  const found = await db.select({ clerkId: users.clerkId }).from(users).where(inArray(users.clerkId, [...clerkIds]));
  const known = new Set(found.map((f) => f.clerkId));
  return clerkIds.filter((id) => !known.has(id));
}

/** Of `userIds`, the ones whose `step` was already claimed (sent, refused or in progress). */
export async function winbackClaimed(step: WinbackStep, userIds: readonly string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await db
    .select({ userId: emailLog.userId })
    .from(emailLog)
    .where(and(inArray(emailLog.userId, [...userIds]), eq(emailLog.kind, `winback_${step}`)));
  return new Set(rows.map((r) => r.userId));
}
