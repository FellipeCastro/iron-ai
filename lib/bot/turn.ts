import { deliver, type Out } from "@/lib/bot/deliver";
import type { Intent } from "@/lib/ai/schemas";
import { finishMessage } from "@/lib/services/messages";
import type { findByChat } from "@/lib/services/users";

// What the steps of one update share (see handle-update.ts): its outcome and how to record it.

export type HandleOptions = {
  isLastAttempt: boolean;
  log: (level: "warn" | "error", msg: string, data?: Record<string, string | number | boolean>) => void;
  /** Handled failures that still deserve an error event, since the run itself succeeds. */
  report: (err: unknown) => void;
};
export type Status = "processed" | "clarify" | "ignored" | "failed";

/** Outcome of one update; the task logs it as a single event, so it carries what explains the reply. */
export type HandleResult = {
  status: Status | "duplicate";
  kind?: "message" | "callback" | "command" | "link";
  userId?: string;
  command?: string;
  linkError?: string;
  intent?: Intent["type"];
  confidence?: number;
  model?: string;
  fallback?: boolean;
  /** served = answered by the shortcut; agree/disagree = shadow comparison against the model. */
  fastPath?: "served" | "agree" | "disagree";
  inputTokens?: number;
  cachedInputTokens?: number;
  outputTokens?: number;
};

export type Finish = (status: Status, parsedJson?: unknown, replies?: Out[]) => Promise<unknown>;
export type Link = NonNullable<Awaited<ReturnType<typeof findByChat>>>;
/** One update of a linked user with access. */
export type Turn = { updateId: number; chatId: number; link: Link; finish: Finish };

export const finisher = (updateId: number): Finish => (status, parsedJson, replies) => finishMessage(updateId, status, parsedJson, replies);

/** The replies are saved with the final status, so a run that fails while sending them is retried from delivery. */
export async function finishAndDeliver({ updateId, chatId, link, finish }: Turn, outs: Out[], status: Status = "processed", parsedJson?: unknown) {
  await finish(status, parsedJson, outs);
  await deliver(updateId, link.user.id, chatId, outs);
}
