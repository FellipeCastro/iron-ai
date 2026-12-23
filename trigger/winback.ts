import { AbortTaskRunError, schemaTask } from "@trigger.dev/sdk";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { users } from "@/db/client";
import { winbackEmail } from "@/lib/email/templates";
import { winbackSince, winbackWindowOpen } from "@/lib/engine/winback";
import { siteUrl } from "@/lib/env";
import { CHECKOUT_URL } from "@/lib/routes";
import { unknownClerkIds, winbackClaimed, type WinbackLead, winbackLeads } from "@/lib/services/winback";
import { type EmailSequence, runSequence, type SequenceCandidate } from "./email-sequence";

const MAX_SENDS = 100;

export const winbackPayload = z.object({
  step: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  /** Defaults to a simulation: sending takes an explicit `false`. */
  dryRun: z.boolean().default(true),
  /** Clerk ids (user_...) of people who already replied. */
  exclude: z.array(z.string().startsWith("user_")).default([]),
});

type WinbackPayload = z.output<typeof winbackPayload>;

const subscribeUrl = () => {
  const url = new URL(`${siteUrl()}${CHECKOUT_URL}`);
  url.searchParams.set("utm_source", "email");
  url.searchParams.set("utm_medium", "winback");
  url.searchParams.set("utm_campaign", "step_3");
  return url.toString();
};

/** One step of the campaign at `now`: lists who would get it (dry run) or sends it. */
export async function runWinback({ step, dryRun, exclude }: WinbackPayload, now: number) {
  const unknown = await unknownClerkIds(exclude);
  if (unknown.length) throw new AbortTaskRunError(`Ids in "exclude" match no account: ${unknown.join(", ")}`);
  const excluded = new Set(exclude);
  const leads = async (where?: Parameters<typeof winbackLeads>[0]) => (await winbackLeads(where)).filter((l) => !excluded.has(l.clerkId));

  if (dryRun) {
    const due = await leads();
    const claimed = await winbackClaimed(step, due.map((l) => l.userId));
    const recipients = due.filter((l) => !claimed.has(l.userId));
    return { dryRun: true as const, windowOpen: winbackWindowOpen(step, now), total: recipients.length, recipients };
  }

  if (!winbackWindowOpen(step, now)) throw new AbortTaskRunError(`Step ${step} is outside its sending dates (lib/engine/winback.ts)`);

  // The lead as re-read right before sending: its group may have changed since the candidate list (cart_3 sent meanwhile).
  const fresh = new Map<string, WinbackLead>();
  const sequence: EmailSequence<SequenceCandidate & WinbackLead> = {
    name: "winback",
    marketing: true,
    candidates: async () => (await leads()).map((l) => ({ ...l, ref: "", since: winbackSince(step, now) })),
    stillDue: async (c) => {
      const [lead] = await leads(eq(users.id, c.userId));
      if (lead) fresh.set(c.userId, lead);
      return Boolean(lead);
    },
    build: async (c, s, contact, unsubscribe) =>
      winbackEmail(s as WinbackPayload["step"], {
        firstName: contact.firstName,
        group: (fresh.get(c.userId) ?? c).group,
        subscribeUrl: subscribeUrl(),
        unsubscribeUrl: unsubscribe!,
      }),
  };
  return { dryRun: false as const, ...(await runSequence(sequence, now, MAX_SENDS)) };
}

/**
 * Win-back campaign for old leads, started by hand from the Trigger.dev dashboard, one step at a time (README). Never
 * scheduled. Safe to run again: each (lead, step) is claimed in email_log before sending (./email-sequence.ts).
 */
export const winback = schemaTask({
  id: "winback-campaign",
  schema: winbackPayload,
  machine: "micro",
  maxDuration: 300,
  run: async (payload) => runWinback(payload, Date.now()),
});
