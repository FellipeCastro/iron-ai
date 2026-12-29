import { auth } from "@clerk/nextjs/server";
import * as Sentry from "@sentry/nextjs";
import { type NextRequest, NextResponse } from "next/server";
import { checkoutSessionId, unverifiedCheckoutUrl } from "@/lib/checkout-return";
import { isDatabaseUnavailable } from "@/lib/db-errors";
import { siteUrl } from "@/lib/env";
import { DASHBOARD_URL, SETTINGS_URL } from "@/lib/routes";
import { userHasAccess } from "@/lib/services/access";
import { syncSubscription } from "@/lib/services/billing";
import { ensureUserOrLeave } from "@/lib/data/load";
import { stripe } from "@/lib/stripe";

// Where Stripe sends the customer after paying. The webhook usually lands a moment later, so the
// subscription is synced here first; otherwise the dashboard gate could bounce a user who just paid.
export async function GET(req: NextRequest) {
  const { userId, redirectToSignIn } = await auth();
  if (!userId) return redirectToSignIn();

  // Settings is not gated and tells the user the subscription is being activated.
  const pending = `${SETTINGS_URL}?checkout=success`;
  const sessionId = checkoutSessionId(req.nextUrl.searchParams.get("session_id"));
  let destination = pending;
  try {
    destination = await destinationAfterPayment(sessionId, userId, pending);
  } catch (err) {
    if (!isDatabaseUnavailable(err)) throw err;
    // The database is out, so nothing about this purchase was checked: Settings shows the outage notice and, once it is
    // back, offers to open this route again (Stripe redelivers the webhook meanwhile).
    if (sessionId) destination = unverifiedCheckoutUrl(sessionId);
    Sentry.captureException(err, { tags: { route: "assinar_sucesso" } });
  }
  return NextResponse.redirect(`${siteUrl()}${destination}`);
}

/** Syncs the subscription that was just paid and says where to go. */
async function destinationAfterPayment(sessionId: string | null, userId: string, pending: string) {
  const user = await ensureUserOrLeave(userId);
  if (sessionId) {
    try {
      const session = await stripe().checkout.sessions.retrieve(sessionId);
      const customer = typeof session.customer === "string" ? session.customer : session.customer?.id;
      const subscription = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
      // Only the session's own customer may sync it.
      if (subscription && customer && customer === user.stripeCustomerId) await syncSubscription(subscription);
    } catch (err) {
      // Not a pending activation: the caller offers to check again.
      if (isDatabaseUnavailable(err)) throw err;
      Sentry.captureException(err, { tags: { route: "assinar_sucesso" } });
    }
  }

  // No access yet: the webhook is still pending.
  return (await userHasAccess(user.id)) ? DASHBOARD_URL : pending;
}
