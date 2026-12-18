import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { db, deletedClerkUsers, linkTokens, telegramLinks, users } from "@/db/client";
import { isUniqueViolation } from "@/lib/db-errors";
import { TooManyAttemptsError } from "@/lib/limits/attempts";

/** The Clerk account was deleted (lib/services/account.ts): its user must not be recreated. */
export class DeletedAccountError extends Error {
  constructor(clerkId: string) {
    super(`Clerk user ${clerkId} was deleted`);
  }
}

/**
 * Creates the user row for a Clerk id unless the account was deleted, in one statement so a deletion committed
 * meanwhile is always seen. `touch` bumps `updated_at` when the row already exists (user.updated).
 * Returns the id when a row was inserted (or touched), null when it already existed or the account was deleted.
 */
export async function insertUserUnlessDeleted(clerkId: string, { touch = false } = {}) {
  const res = await db.execute(sql`
    insert into ${users} (clerk_id)
    select ${clerkId} where not exists (select 1 from ${deletedClerkUsers} where clerk_id = ${clerkId})
    on conflict (clerk_id) do ${touch ? sql`update set updated_at = now()` : sql`nothing`}
    returning id`);
  const row = res.rows[0] as { id: string } | undefined;
  return row?.id ?? null;
}

export async function isClerkUserDeleted(clerkId: string) {
  return Boolean(await db.query.deletedClerkUsers.findFirst({ where: eq(deletedClerkUsers.clerkId, clerkId) }));
}

/**
 * The app user for a Clerk id, created on the fly if the Clerk webhook has not arrived yet.
 * Throws DeletedAccountError for a deleted account (a session that outlived the deletion).
 */
export async function ensureUser(clerkId: string) {
  const existing = await db.query.users.findFirst({ where: eq(users.clerkId, clerkId) });
  if (existing) return existing;
  await insertUserUnlessDeleted(clerkId);
  const created = await db.query.users.findFirst({ where: eq(users.clerkId, clerkId) });
  if (!created) throw new DeletedAccountError(clerkId);
  return created;
}

/** Linked user for a Telegram chat. */
export async function findByChat(chatId: number) {
  const link = await db.query.telegramLinks.findFirst({ where: eq(telegramLinks.chatId, chatId), with: { user: true } });
  return link ?? null;
}

/** Replaces the conversation state kept on the user's Telegram link (see lib/telegram/state.ts for its shape). */
export const saveChatState = (userId: string, chatState: unknown) => db.update(telegramLinks).set({ chatState }).where(eq(telegramLinks.userId, userId));

/** Weekdays the user trains on (ISO numbers, 1 = Monday), as typed in the bot's onboarding. */
export const setTrainingDays = (userId: string, trainingDays: number[]) => db.update(users).set({ trainingDays }).where(eq(users.id, userId));

/** Training time ("HH:MM"; null = no reminder). Returns the user's weekdays, which the onboarding summary shows. */
export async function setReminderTime(userId: string, reminderTime: string | null) {
  const [saved] = await db.update(users).set({ reminderTime }).where(eq(users.id, userId)).returning({ trainingDays: users.trainingDays });
  return saved;
}

/** Settings saved from the site. Targets already in set_targets keep their loads; the new increment applies from the next load-up. */
export const updateSettings = (
  userId: string,
  settings: { timezone: string; reminderTime: string | null; trainingDays: number[]; weightIncrementKg: number },
) => db.update(users).set(settings).where(eq(users.id, userId));

// ---------- Deep-link tokens ----------

export const LINK_TOKEN_TTL_MIN = 15;
const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Links a user may create within LINK_TOKEN_TTL_MIN. */
export const MAX_LINK_TOKENS = 10;

/**
 * Single-use token for t.me/<bot>?start=<token>. Only its hash is stored. Throws TooManyAttemptsError when the user
 * already created MAX_LINK_TOKENS in the last LINK_TOKEN_TTL_MIN (the ones whose deadline has not passed, used or not).
 */
export async function createLinkToken(userId: string) {
  // 24 bytes → 32 base64url chars, within Telegram's 64-char [A-Za-z0-9_-] start parameter.
  const token = randomBytes(24).toString("base64url");
  // Both dates come from this server's clock, which may differ from the database's.
  const now = new Date();
  const expiresAt = new Date(now.getTime() + LINK_TOKEN_TTL_MIN * 60_000);
  // The lock comes first, so parallel calls of one user count one at a time and each sees the tokens before it.
  const [, inserted] = await db.batch([
    db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`link-token:${userId}`}, 0))`),
    db.execute(sql`
      insert into link_tokens (token_hash, user_id, expires_at)
      select ${hashToken(token)}, ${userId}::uuid, ${expiresAt.toISOString()}::timestamptz
      where (select count(*) from link_tokens where user_id = ${userId}::uuid and expires_at > ${now.toISOString()}::timestamptz) < ${MAX_LINK_TOKENS}::int
      returning token_hash`),
  ]);
  if (inserted.rows.length === 0) throw new TooManyAttemptsError("telegram link");
  return token;
}

export type LinkResult = { ok: true; userId: string } | { ok: false; reason: "invalid" | "chat_taken" };

export async function consumeLinkToken(token: string, chatId: number, username: string | null): Promise<LinkResult> {
  const [claimed] = await db
    .update(linkTokens)
    .set({ usedAt: new Date() })
    .where(and(eq(linkTokens.tokenHash, hashToken(token)), isNull(linkTokens.usedAt), gt(linkTokens.expiresAt, new Date())))
    .returning({ userId: linkTokens.userId });
  if (!claimed) return { ok: false, reason: "invalid" };

  const other = await findByChat(chatId);
  if (other && other.userId !== claimed.userId) return { ok: false, reason: "chat_taken" };

  // One chat per account: linking again (new phone, new chat) replaces the previous chat.
  try {
    await db
      .insert(telegramLinks)
      .values({ userId: claimed.userId, chatId, username, chatState: null })
      .onConflictDoUpdate({ target: telegramLinks.userId, set: { chatId, username, chatState: null, linkedAt: new Date() } });
  } catch (err) {
    // The check above is a read: another user can take this chat between it and the write. The unique
    // chat_id column is the real guard, so a violation here means the same thing as the check.
    if (isUniqueViolation(err)) return { ok: false, reason: "chat_taken" };
    throw err;
  }
  return { ok: true, userId: claimed.userId };
}

export const unlinkTelegram = (userId: string) => db.delete(telegramLinks).where(eq(telegramLinks.userId, userId));
