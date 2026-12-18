import { and, desc, eq, gt, inArray, ne } from "drizzle-orm";
import { db, messages, serviceDb } from "@/db/client";

// The `messages` row of a Telegram update: one per `update_id`. It is both the log of what the bot did with the
// update and the guard that makes handling idempotent (see handleUpdate). Only the access lives here; the decisions
// about when to claim, finish or skip are the bot's. This control is the server's, so it goes through serviceDb even
// from inside runAsBot; only the conversation read back for the parser (recentExchanges) runs as the user.

export type MessageStatus = (typeof messages.$inferInsert)["status"];

/** Inserts the row for this update. False when an earlier delivery already created it (nothing is overwritten). */
export async function claimMessage(row: { updateId: number; userId: string | null; rawText: string | null }) {
  const [claimed] = await serviceDb.insert(messages).values(row).onConflictDoNothing({ target: messages.updateId }).returning({ id: messages.id });
  return Boolean(claimed);
}

export const findMessage = (updateId: number) => serviceDb.query.messages.findFirst({ where: eq(messages.updateId, updateId) });

/** Sets the final status and, in the same write, the replies still to deliver (so a retry can send them). */
export const finishMessage = (updateId: number, status: MessageStatus, parsedJson?: unknown, replies?: unknown[]) =>
  serviceDb
    .update(messages)
    .set({ status, parsedJson: parsedJson ?? null, replies: replies ?? null, repliesSent: 0 })
    .where(eq(messages.updateId, updateId));

/** Records that the first `count` replies reached the chat. */
export const setRepliesSent = (updateId: number, count: number) => serviceDb.update(messages).set({ repliesSent: count }).where(eq(messages.updateId, updateId));

export const setMessageUser = (updateId: number, userId: string) => serviceDb.update(messages).set({ userId }).where(eq(messages.updateId, updateId));

export const setMessageRawText = (updateId: number, rawText: string) => serviceDb.update(messages).set({ rawText }).where(eq(messages.updateId, updateId));

/**
 * The user's latest handled updates since `since`, oldest → newest, excluding the one being handled: what they wrote
 * and the replies the bot decided. Fed to the parser so a message can refer to the previous ones ("essa é a terceira").
 */
export async function recentExchanges(userId: string, currentUpdateId: number, since: Date, limit: number) {
  const rows = await db
    .select({ rawText: messages.rawText, replies: messages.replies })
    .from(messages)
    .where(
      and(
        eq(messages.userId, userId),
        ne(messages.updateId, currentUpdateId),
        gt(messages.createdAt, since),
        inArray(messages.status, ["processed", "clarify"]),
      ),
    )
    .orderBy(desc(messages.createdAt))
    .limit(limit);
  return rows.reverse();
}
