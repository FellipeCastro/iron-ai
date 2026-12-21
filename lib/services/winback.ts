import { and, eq, inArray, isNull, lt, type SQL } from "drizzle-orm";
import { db, emailLog, subscriptions, users } from "@/db/client";
import { sequenceKinds, sequenceStepOfKind } from "@/lib/engine/email-sequences";
import { type CartLogRow, WINBACK_SIGNUP_BEFORE, type WinbackGroup, winbackGroup, winbackReceives, type WinbackStep } from "@/lib/engine/winback";

type EmailKind = (typeof emailLog.$inferSelect)["kind"];

export type WinbackLead = { userId: string; clerkId: string; group: WinbackGroup };

/** Leads (never subscribed, not complimentary, not opted out) who receive `step` at `now`, sent already or not. */
export async function winbackLeads(step: WinbackStep, now: number, where?: SQL): Promise<WinbackLead[]> {
  const rows = await db
    .select({ userId: users.id, clerkId: users.clerkId, createdAt: users.createdAt, kind: emailLog.kind, status: emailLog.status, claimedAt: emailLog.sentAt })
    .from(users)
    .leftJoin(subscriptions, eq(subscriptions.userId, users.id))
    .leftJoin(emailLog, and(eq(emailLog.userId, users.id), inArray(emailLog.kind, sequenceKinds("cart") as EmailKind[])))
    .where(
      and(
        eq(users.complimentary, false),
        isNull(users.marketingOptOutAt),
        isNull(subscriptions.userId),
        lt(users.createdAt, new Date(WINBACK_SIGNUP_BEFORE)),
        where,
      ),
    )
    .orderBy(users.createdAt, users.id);

  const leads = new Map<string, { clerkId: string; createdAt: number; cart: CartLogRow[] }>();
  for (const r of rows) {
    const lead = leads.get(r.userId) ?? { clerkId: r.clerkId, createdAt: r.createdAt.getTime(), cart: [] };
    const cartStep = r.kind && sequenceStepOfKind("cart", r.kind);
    if (cartStep && r.status && r.claimedAt) lead.cart.push({ step: cartStep, status: r.status, claimedAt: r.claimedAt.getTime() });
    leads.set(r.userId, lead);
  }
  return [...leads].flatMap(([userId, { clerkId, createdAt, cart }]) => {
    const group = winbackGroup(cart, createdAt, now);
    return group && winbackReceives(group, step) ? [{ userId, clerkId, group }] : [];
  });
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
