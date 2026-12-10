import "../db/env";
import { eq, isNull } from "drizzle-orm";
import { db, subscriptions } from "../db/client";
import { syncSubscription } from "../lib/subscription-sync";

/**
 * Fills subscriptions.started_at on rows synced before the column existed (migration 0031 left them null). Without it
 * the activation e-mails (trigger/lifecycle-emails.ts) skip the subscriber. Each row is re-synced from Stripe by
 * syncSubscription, the same path the webhooks use, so nothing but Stripe's current state is written.
 *
 * Usage: npm run db:backfill-started-at            (lists the rows, changes nothing)
 *        npm run db:backfill-started-at -- --apply (syncs them)
 */
async function main() {
  const apply = process.argv.includes("--apply");
  const rows = await db
    .select({ id: subscriptions.stripeSubscriptionId, userId: subscriptions.userId, status: subscriptions.status })
    .from(subscriptions)
    .where(isNull(subscriptions.startedAt));

  console.log(`${rows.length} subscription(s) without started_at${apply ? "" : " (dry run, pass --apply to sync)"}`);
  for (const row of rows) {
    if (!apply) {
      console.log(`  ${row.id}  user ${row.userId}  ${row.status}`);
      continue;
    }
    await syncSubscription(row.id);
    const after = await db.query.subscriptions.findFirst({
      where: eq(subscriptions.stripeSubscriptionId, row.id),
      columns: { startedAt: true },
    });
    console.log(`  ${row.id}  user ${row.userId}  started_at ${after?.startedAt?.toISOString() ?? "still null"}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
