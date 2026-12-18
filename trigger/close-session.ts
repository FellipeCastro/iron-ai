import { retry, task } from "@trigger.dev/sdk";
import { eq } from "drizzle-orm";
import { db, runAsBot, sessions } from "@/db/client";
import { durationPrompt } from "@/lib/bot/duration";
import { isInactive } from "@/lib/engine/session";
import { loadRoutine } from "@/lib/services/routine";
import { closeSession, markSummarySent } from "@/lib/services/workout";
import { sendMessage, TelegramError } from "@/lib/telegram/client";
import * as render from "@/lib/telegram/render";
import { userChat } from "./handle-message";
import { errorAttrs, log } from "./log";

export type CloseSessionPayload = { sessionId: string };

/** Closes a session idle for 90 minutes and sends the summary. Triggered by the tick cron. */
export const closeInactiveSession = task({
  id: "close-inactive-session",
  machine: "micro",
  concurrency: userChat,
  run: async ({ sessionId }: CloseSessionPayload) => {
    const session = await db.query.sessions.findFirst({
      where: eq(sessions.id, sessionId),
      with: { user: { with: { telegramLink: true } } },
    });
    // A set may have arrived between the cron query and this run (same per-user queue as messages).
    if (!session || session.endedAt || !isInactive(session.lastSetAt ?? session.startedAt, new Date())) {
      return { closed: false };
    }

    // The payload only names the session: its owner, read above as the server, is who the rest runs as.
    const closed = await runAsBot(session.userId, async () => closeSession(session.user, sessionId, "inactive", await loadRoutine(session.userId)));
    const chatId = session.user.telegramLink?.chatId;
    if (!closed || !chatId) {
      log.info("Session closed for inactivity", { session_id: sessionId, user_id: session.userId, closed: Boolean(closed), notified: false });
      return { closed: Boolean(closed), notified: false };
    }

    // The close already happened, so a task retry would find nothing to do: retry just the send.
    const text = render.summary({ sessionId, closeReason: "inactive", day: closed.day, data: closed.data, next: closed.next });
    try {
      await retry.onThrow(() => sendMessage(chatId, text), { maxAttempts: 3 });
      await runAsBot(session.userId, async () => void (await markSummarySent(session.userId, sessionId)));
      // The summary is out, so a failed prompt must not fail the run: the duration just stays as estimated.
      const prompt = await runAsBot(session.userId, () => durationPrompt(session.userId, closed)).catch(() => null);
      if (prompt) await sendMessage(chatId, prompt.text, prompt.keyboard).catch(() => undefined);
      log.info("Session closed for inactivity", { session_id: sessionId, user_id: session.userId, closed: true, notified: true });
      return { closed: true, notified: true };
    } catch (err) {
      log.warn(err instanceof TelegramError && err.isBlocked ? "User blocked the bot" : "Summary not delivered", {
        session_id: sessionId,
        user_id: session.userId,
        ...errorAttrs(err),
      });
      return { closed: true, notified: false };
    }
  },
});
