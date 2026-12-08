import { createHmac, timingSafeEqual } from "node:crypto";
import { requireEnv, siteUrl } from "@/lib/env";

// Unsubscribe links carry the user id and an HMAC of it, so the route can trust the id without a session.
// Rotating EMAIL_UNSUBSCRIBE_SECRET invalidates links already sent.

export const UNSUBSCRIBE_PATH = "/api/email/unsubscribe";

const sign = (userId: string) => createHmac("sha256", requireEnv("EMAIL_UNSUBSCRIBE_SECRET")).update(`unsubscribe:${userId}`).digest("base64url");

export function unsubscribeToken(userId: string) {
  return sign(userId);
}

export function verifyUnsubscribeToken(userId: string, token: string) {
  const expected = Buffer.from(sign(userId));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export const unsubscribeUrl = (userId: string) =>
  `${siteUrl()}${UNSUBSCRIBE_PATH}?u=${encodeURIComponent(userId)}&t=${encodeURIComponent(unsubscribeToken(userId))}`;

/** RFC 8058 one-click headers, required by Gmail and Yahoo for bulk senders. */
export const unsubscribeHeaders = (userId: string) => ({
  "List-Unsubscribe": `<${unsubscribeUrl(userId)}>`,
  "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
});
