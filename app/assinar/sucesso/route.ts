import { auth } from "@clerk/nextjs/server";
import * as Sentry from "@sentry/nextjs";
import { type NextRequest, NextResponse } from "next/server";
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
  let destination = pending;
  try {
    destination = await destinationAfterPayment(req, userId, pending);
  } catch (err) {
    if (!isDatabaseUnavailable(err)) throw err;
    // The customer just paid and the database is out: Settings shows the outage notice, and the activation once it is
    // back (Stripe redelivers the webhook meanwhile).
    Sentry.captureException(err, { tags: { route: "assinar_sucesso" } });
  }
  return NextResponse.redirect(`${siteUrl()}${destination}`);
}

/** Syncs the subscription that was just paid and says where to go. */
async function destinationAfterPayment(req: NextRequest, userId: string, pending: string) {
  const user = await ensureUserOrLeave(userId);
  const sessionId = req.nextUrl.searchParams.get("session_id");
  if (sessionId?.startsWith("cs_")) {
    try {
      const session = await stripe().checkout.sessions.retrieve(sessionId);
      const customer = typeof session.customer === "string" ? session.customer : session.customer?.id;
      const subscription = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
      // Only the session's own customer may sync it.
      if (subscription && customer && customer === user.stripeCustomerId) await syncSubscription(subscription);
    } catch (err) {
      Sentry.captureException(err, { tags: { route: "assinar_sucesso" } });
    }
  }

  // No access yet: the webhook is still pending.
  return (await userHasAccess(user.id)) ? DASHBOARD_URL : pending;
}
