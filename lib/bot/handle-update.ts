import { runAsBot } from "@/db/client";
import { loadCtx, saveState } from "@/lib/bot/context";
import { handleCallback } from "@/lib/bot/callbacks";
import { claimUpdate } from "@/lib/bot/claim";
import { handleCommand } from "@/lib/bot/commands";
import { deliver, type Out } from "@/lib/bot/deliver";
import { execute } from "@/lib/bot/intents";
import { interpret } from "@/lib/bot/interpret";
import { messageText } from "@/lib/bot/message-text";
import { handleAwaitedText } from "@/lib/bot/onboarding";
import { finishAndDeliver, finisher, type HandleOptions, type HandleResult, type Turn } from "@/lib/bot/turn";
import { userHasAccess } from "@/lib/services/access";
import { loadRoutine } from "@/lib/services/routine";
import { setMessageUser } from "@/lib/services/messages";
import { consumeLinkToken, findByChat } from "@/lib/services/users";
import { updateAlreadyLogged } from "@/lib/services/workout";
import { answerCallbackQuery, clearKeyboard, sendMessage, sendTyping, type TgCallbackQuery, type TgUpdate, type TgVoice } from "@/lib/telegram/client";
import * as render from "@/lib/telegram/render";
import { tappedButton } from "@/lib/telegram/state";

export { CONFIRM_BELOW } from "@/lib/bot/intents";
export type { HandleOptions, HandleResult } from "@/lib/bot/turn";

// Conversation flow for one Telegram update: claim it, decide who may proceed, get its text, interpret it, execute it
// and deliver the replies. The LLM only turns text into an Intent; everything after that (exercise matching,
// progression, records, replies) is deterministic code and templates.

/**
 * Entry point used by the trigger task. Idempotent per `update_id` (see the `messages` row guard).
 * Who the chat belongs to, access and linking are decided here, as the server; from there on the update is handled as
 * that user, under RLS (runAsBot).
 */
export async function handleUpdate(update: TgUpdate, opts: HandleOptions): Promise<HandleResult> {
  const message = update.message ?? update.edited_message;
  const callback = update.callback_query;
  const chat = message?.chat ?? callback?.message?.chat;
  if (!chat || chat.type !== "private") return { status: "ignored" };
  // Edits are not re-applied: the log is append-only and corrections are explicit.
  if (update.edited_message) return { status: "ignored" };

  const link = await findByChat(chat.id);
  const finish = finisher(update.update_id);
  const settled = await claimUpdate({ updateId: update.update_id, chatId: chat.id, rawText: message?.text ?? callback?.data ?? null, link, finish });
  if (settled) return settled;

  if (callback) {
    if (!link) {
      await answerCallbackQuery(callback.id);
      await finish("ignored");
      return { status: "ignored", kind: "callback" };
    }
    if (!(await userHasAccess(link.userId))) {
      await answerCallbackQuery(callback.id).catch(() => undefined);
      await finish("ignored");
      await sendMessage(chat.id, render.subscriptionRequired());
      return { status: "ignored", kind: "callback", userId: link.userId };
    }
    return runAsBot(link.userId, () => handleTap({ updateId: update.update_id, chatId: chat.id, link, finish }, callback));
  }

  const text = message?.text?.trim();
  const voice = message?.voice ?? message?.audio;
  if (!text && !voice) {
    await finish("ignored");
    await sendMessage(chat.id, render.nonText());
    return { status: "ignored", kind: "message", userId: link?.userId };
  }

  // /start <token> links the chat; works whether or not this chat is already linked.
  const start = text?.match(/^\/start(?:@\w+)?(?:\s+([A-Za-z0-9_-]{16,64}))?$/);
  if (start?.[1]) {
    return linkChat({ updateId: update.update_id, chatId: chat.id, finish }, start[1], message?.from?.username ?? null);
  }

  if (!link) {
    await finish("ignored");
    await sendMessage(chat.id, render.notLinked());
    return { status: "ignored", kind: "message" };
  }

  // No subscription: nothing runs (and no model call is paid for). Linking above still works.
  if (!(await userHasAccess(link.userId))) {
    await finish("ignored");
    await sendMessage(chat.id, render.subscriptionRequired());
    return { status: "ignored", kind: "message", userId: link.userId };
  }

  return runAsBot(link.userId, () => handleMessage({ updateId: update.update_id, chatId: chat.id, link, finish }, text, voice, opts));
}

/** "/start <token>" from the site: links the chat to the account that created the token. */
async function linkChat({ updateId, chatId, finish }: Omit<Turn, "link">, token: string, username: string | null): Promise<HandleResult> {
  const result = await consumeLinkToken(token, chatId, username);
  await finish("processed");
  if (!result.ok) {
    await sendMessage(chatId, result.reason === "chat_taken" ? render.linkChatTaken() : render.linkInvalid());
    return { status: "processed", kind: "link", linkError: result.reason };
  }
  await setMessageUser(updateId, result.userId);
  await sendMessage(chatId, render.linked(Boolean(await runAsBot(result.userId, () => loadRoutine(result.userId)))));
  return { status: "processed", kind: "link", userId: result.userId };
}

/** A tap on an inline-keyboard button. */
async function handleTap({ updateId, chatId, link, finish }: Turn, callback: TgCallbackQuery): Promise<HandleResult> {
  const ctx = await loadCtx(updateId, chatId, link.user, link.chatState);
  // Read before handling: the tap clears (or replaces) the step it answers.
  const tapped = tappedButton(ctx.state.pending, callback.data);
  const messageId = callback.message?.message_id;
  const outs = await handleCallback(ctx, callback.data);
  // The question stays in the chat with the chosen option under it; the reply comes as a new message.
  const replies: Out[] = tapped && messageId ? [{ text: render.answeredPrompt(tapped.prompt, tapped.label), edit: messageId }, ...outs] : outs;
  await finish("processed", undefined, replies);
  await answerCallbackQuery(callback.id).catch(() => undefined);
  // An expired or unrecognized keyboard (or one saved before questions were kept) just loses its buttons.
  if (!tapped && messageId) await clearKeyboard(chatId, messageId).catch(() => undefined);
  await deliver(updateId, ctx.user.id, chatId, replies);
  return { status: "processed", kind: "callback", userId: link.userId };
}

/** A typed message or a voice note: transcribed, parsed into an Intent and applied. */
async function handleMessage(turn: Turn, typed: string | undefined, voice: TgVoice | undefined, opts: HandleOptions): Promise<HandleResult> {
  const { updateId, chatId, link } = turn;
  const content = await messageText(turn, typed, voice, opts);
  if ("done" in content) return content.done;
  const { text } = content;

  const ctx = await loadCtx(updateId, chatId, link.user, link.chatState);

  // A durable marker means an earlier run already wrote this update's sets: skip parsing (no model call, no
  // second log) and let updateAlreadyLogged finish any target rebuild that run did not complete.
  if (await updateAlreadyLogged(updateId, link.userId)) {
    await finishAndDeliver(turn, [{ text: render.alreadyLogged() }]);
    return { status: "processed", kind: "message", userId: link.userId };
  }

  // Steps that wait for typed text (training time, corrected duration) consume the message.
  if (ctx.state.pending && !text.startsWith("/")) {
    const awaited = await handleAwaitedText(ctx, ctx.state.pending, text);
    if (awaited) {
      await finishAndDeliver(turn, awaited);
      return { status: "processed", kind: "message", userId: link.userId };
    }
  }

  // A new message abandons whatever was waiting for a button.
  if (ctx.state.pending) await saveState(ctx, { pending: null });

  const command = await handleCommand(ctx, text);
  if (command) {
    await finishAndDeliver(turn, command);
    return { status: "processed", kind: "command", userId: link.userId, command: text.match(/^\/(\w+)/)?.[1]?.toLowerCase() };
  }

  await sendTyping(chatId);
  const parsed = await interpret(ctx, text, turn, opts);
  if ("done" in parsed) return parsed.done;

  const outs = await execute(ctx, parsed.parsed.intent, {}, parsed.parsed.confidence, false);
  const status = parsed.parsed.intent.type === "clarify" ? "clarify" : "processed";
  await finishAndDeliver(turn, outs, status, { ...parsed.parsed, model: parsed.model });
  return {
    status,
    kind: "message",
    userId: link.userId,
    intent: parsed.parsed.intent.type,
    confidence: parsed.parsed.confidence,
    model: parsed.model,
    fallback: parsed.fallback,
    fastPath: parsed.fastPath,
    inputTokens: parsed.usage.inputTokens,
    cachedInputTokens: parsed.usage.cachedInputTokens,
    outputTokens: parsed.usage.outputTokens,
  };
}
