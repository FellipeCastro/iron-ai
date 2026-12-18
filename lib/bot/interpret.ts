import { parserContext, pool, type Ctx } from "@/lib/bot/context";
import { failedModelCall } from "@/lib/bot/model-failure";
import type { HandleOptions, HandleResult, Turn } from "@/lib/bot/turn";
import { fastParse, fastPathMode, sameIntent } from "@/lib/ai/fast-parse";
import { applyWrittenName, groundSetNumbers, numbersGrounded } from "@/lib/ai/grounding";
import { parseMessage, type ParseResult } from "@/lib/ai/parse-message";
import type { ParserContext } from "@/lib/ai/prompts";

const FAST_PATH_MODEL = "fast-path";

/** Turns the text into an Intent, by the shortcut or the model, and checks it against the text. `done` = the model call failed and the update ended here. */
export async function interpret(
  ctx: Ctx,
  text: string,
  turn: Turn,
  opts: HandleOptions,
): Promise<(ParseResult & Pick<HandleResult, "fastPath">) | { done: HandleResult }> {
  const userId = ctx.user.id;
  const mode = fastPathMode();
  // Shortcut for plain messages ("supino 3x10 20kg", "terminei"): no model call, so it also keeps working
  // when a budget is spent. In shadow mode it only observes: the model still answers.
  const fast = mode === "off" ? null : await fastParse(text, () => pool(ctx));
  let fastPath: HandleResult["fastPath"];
  let parsed: ParseResult;
  let parserCtx: ParserContext | null = null;
  if (fast && mode === "on") {
    parsed = { parsed: fast.parsed, model: FAST_PATH_MODEL, fallback: false, usage: { inputTokens: 0, cachedInputTokens: 0, outputTokens: 0 }, budgetAlert: false };
    fastPath = "served";
  } else {
    try {
      parserCtx = await parserContext(ctx);
      parsed = await parseMessage(text, parserCtx, userId);
    } catch (err) {
      return { done: await failedModelCall(err, "Parser failed on last attempt", turn, opts) };
    }
    if (fast) {
      fastPath = sameIntent(fast, parsed.parsed, await pool(ctx)) ? "agree" : "disagree";
      if (fastPath === "disagree") {
        opts.log("warn", "Fast path disagrees with the model", { user_id: userId, fast_intent: fast.parsed.intent.type, model_intent: parsed.parsed.intent.type });
      }
    }
  }
  if (parsed.budgetAlert) opts.log("warn", "OpenAI spend crossed the alert threshold", { model: parsed.model });

  // The model's answer is checked against the message itself: a number the user never wrote is not logged (the
  // user is asked to resend), and an exercise written in the message beats one inferred from the conversation.
  const earlier = parserCtx && {
    userTexts: (parserCtx.history ?? []).map((h) => h.user),
    logged: parserCtx.sessionSets.flatMap((s) => [s.weight, s.reps]),
    loggedCount: parserCtx.sessionSets.length,
  };
  if (!numbersGrounded(parsed.parsed, text, earlier ?? undefined)) {
    opts.log("warn", "Parser returned numbers absent from the message", { user_id: userId, model: parsed.model, intent: parsed.parsed.intent.type });
    parsed = { ...parsed, parsed: { intent: { type: "clarify", reason: "ambiguous" }, confidence: parsed.parsed.confidence } };
  }
  if (parsed.parsed.intent.type === "log_sets") {
    parsed = { ...parsed, parsed: groundSetNumbers(applyWrittenName(parsed.parsed, text, await pool(ctx)), text) };
  }
  return { ...parsed, fastPath };
}
