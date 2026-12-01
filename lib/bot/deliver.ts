import { setRepliesSent } from "@/lib/services/messages";
import { markSummarySent } from "@/lib/services/workout";
import { editMessageText, sendMessage, type InlineKeyboard } from "@/lib/telegram/client";

// How the bot's replies reach the chat. Every flow returns `Out[]`; only this module talks to Telegram for them.

/**
 * One reply: its text, an optional inline keyboard, and the session whose summary it is (marked as sent on delivery).
 * `edit` rewrites an earlier bot message instead of sending a new one (a question once its button was tapped).
 */
export type Out = { text: string; keyboard?: InlineKeyboard; sessionId?: string; edit?: number };

/**
 * Sends replies in order, starting at `from`. The replies were saved on the update's `messages` row when it was
 * finished, and progress is saved after each one, so a retried run resumes at the first unsent reply (see handleUpdate).
 */
export async function deliver(updateId: number, userId: string | null | undefined, chatId: number, outs: Out[], from = 0) {
  for (let i = from; i < outs.length; i++) {
    const out = outs[i];
    // An edit only decorates an old message: if Telegram refuses it (too old, unchanged), the real reply follows anyway.
    if (out.edit) await editMessageText(chatId, out.edit, out.text, out.keyboard).catch(() => null);
    else await sendMessage(chatId, out.text, out.keyboard);
    if (out.sessionId && userId) await markSummarySent(userId, out.sessionId);
    await setRepliesSent(updateId, i + 1);
  }
}
