import { eq } from "drizzle-orm";
import { db, telegramLinks } from "@/db/client";
import type { ClosedSession } from "@/lib/services/workout";
import type { InlineKeyboard } from "@/lib/telegram/client";
import { durationKeyboard } from "@/lib/telegram/keyboards";
import * as render from "@/lib/telegram/render";
import { newPendingId, stampPending, withPrompt } from "@/lib/telegram/state";

/**
 * Asks the user to confirm (or edit) the duration of a session that just closed. Stores the pending step in the
 * chat state, so the buttons and the typed correction are handled by `handleUpdate`.
 */
export async function durationPrompt(userId: string, closed: ClosedSession): Promise<{ text: string; keyboard: InlineKeyboard }> {
  const id = newPendingId();
  const minutes = closed.data.durationMin;
  const out = { text: render.confirmDuration(minutes), keyboard: durationKeyboard(id) };
  await db
    .update(telegramLinks)
    .set({ chatState: stampPending({ pending: withPrompt({ kind: "duration" as const, id, sessionId: closed.session.id, minutes }, out) }) })
    .where(eq(telegramLinks.userId, userId));
  return out;
}
