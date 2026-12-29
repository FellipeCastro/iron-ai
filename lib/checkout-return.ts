import { z } from "zod";
import { CHECKOUT_URL, SETTINGS_URL } from "@/lib/routes";

const sessionIdSchema = z.string().max(255).regex(/^cs_\w+$/);

/** The Checkout Session id of a return URL, or null when it is not one. Says nothing about who owns the session. */
export function checkoutSessionId(value: unknown) {
  const parsed = sessionIdSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/** Where Stripe returns after payment. Opening it again only repeats the sync. */
export const checkoutReturnUrl = (sessionId: string) => `${CHECKOUT_URL}/sucesso?session_id=${sessionId}`;

/** Settings for a return the server could not check: keeps the session, so the page can offer to check it again. */
export const unverifiedCheckoutUrl = (sessionId: string) => `${SETTINGS_URL}?checkout=unverified&session_id=${sessionId}`;
