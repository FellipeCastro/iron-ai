import { failedModelCall } from "@/lib/bot/model-failure";
import type { HandleOptions, HandleResult, Turn } from "@/lib/bot/turn";
import { MAX_VOICE_SECONDS, transcribeVoice, voiceTooLong } from "@/lib/ai/transcribe";
import { setMessageRawText } from "@/lib/services/messages";
import { sendMessage, sendTyping, type TgVoice } from "@/lib/telegram/client";
import * as render from "@/lib/telegram/render";

/** The message as text: what was typed, or the transcription of a voice note. `done` = the update ended here. */
export async function messageText(turn: Turn, typed: string | undefined, voice: TgVoice | undefined, opts: HandleOptions): Promise<{ text: string } | { done: HandleResult }> {
  const { updateId, chatId, link, finish } = turn;
  let text = typed;

  // Voice notes are transcribed only now, after linking and access checks, so no one else costs a model call.
  if (!text && voice) {
    if (voiceTooLong(voice)) {
      await finish("ignored");
      await sendMessage(chatId, render.audioTooLong(MAX_VOICE_SECONDS));
      return { done: { status: "ignored", kind: "message", userId: link.userId } };
    }
    await sendTyping(chatId);
    try {
      text = await transcribeVoice(voice, link.userId);
    } catch (err) {
      return { done: await failedModelCall(err, "Transcription failed on last attempt", turn, opts) };
    }
    if (!text) {
      await finish("clarify");
      await sendMessage(chatId, render.audioUnclear());
      return { done: { status: "clarify", kind: "message", userId: link.userId } };
    }
    await setMessageRawText(updateId, text);
  }
  // Suspect (probably unreachable: the caller turns away updates without text and voice): this exits without finish(),
  // so the `messages` row would stay "received".
  if (!text) return { done: { status: "ignored", kind: "message", userId: link.userId } };
  return { text };
}
