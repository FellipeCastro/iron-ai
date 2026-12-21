import { deliver, type Out } from "@/lib/bot/deliver";
import type { Finish, HandleResult, Link } from "@/lib/bot/turn";
import { claimMessage, findMessage } from "@/lib/services/messages";

/** First step: takes the update for this run. Returns the final result when there is nothing left to do for it, else null. */
export async function claimUpdate(
  { updateId, chatId, rawText, link, finish }: { updateId: number; chatId: number; rawText: string | null; link: Link | null | undefined; finish: Finish },
): Promise<HandleResult | null> {
  const claimed = await claimMessage({ updateId, userId: link?.userId ?? null, rawText });
  if (!claimed) {
    const existing = await findMessage(updateId);
    // Already handled by an earlier run (task retry or webhook redelivery): writes must not happen twice. Only the
    // replies that run saved but did not get to send are delivered, starting at the first unsent one.
    if (existing && existing.status !== "received") {
      const replies = (existing.replies as Out[] | null) ?? [];
      if (existing.repliesSent < replies.length) {
        await deliver(updateId, existing.userId, chatId, replies, existing.repliesSent);
      }
      return { status: "duplicate", userId: link?.userId };
    }
    // The webhook admitted (and counted) this update for another account than the one the chat resolves to now
    // (chat relinked or unlinked in between): nothing may be written on the wrong account's behalf.
    if (existing?.userId && existing.userId !== link?.userId) {
      await finish("ignored");
      return { status: "ignored", userId: link?.userId };
    }
  }
  return null;
}
