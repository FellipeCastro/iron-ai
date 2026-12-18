import type { HandleOptions, HandleResult, Turn } from "@/lib/bot/turn";
import { BudgetExceededError, UserBudgetExceededError } from "@/lib/limits";
import { sendMessage } from "@/lib/telegram/client";
import * as render from "@/lib/telegram/render";

/**
 * A model call (transcription or parsing) threw. A spent budget, or the last attempt, answers the user and ends the
 * update as failed; any other error is rethrown so the task retries. `failureLog` is the last-attempt log message.
 */
export async function failedModelCall(
  err: unknown,
  failureLog: string,
  { chatId, link, finish }: Turn,
  opts: HandleOptions,
): Promise<HandleResult> {
  const { userId } = link;
  const budget = err instanceof BudgetExceededError;
  const userBudget = err instanceof UserBudgetExceededError;
  if (!budget && !userBudget && !opts.isLastAttempt) throw err; // let the task retry
  if (budget || userBudget) {
    opts.log("error", budget ? "OpenAI daily budget exceeded" : "OpenAI per-user daily budget exceeded", { user_id: userId });
  } else {
    opts.log("error", failureLog, { user_id: userId });
    opts.report(err);
  }
  await finish("failed");
  await sendMessage(chatId, userBudget ? render.rateLimited() : render.unavailable());
  return { status: "failed", kind: "message", userId };
}
