import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { db, emailLog } from "@/db/client";
import { type ClerkContact, clerkContacts } from "@/lib/clerk-backend";
import { EmailError, sendEmail } from "@/lib/email/client";
import { unsubscribeHeaders, unsubscribeUrl } from "@/lib/email/unsubscribe";
import { dueSequenceStep, SEQUENCES, type SequenceName, sequenceKind, sequenceKinds, sequenceStepOfKind } from "@/lib/engine/email-sequences";
import { numberEnv } from "@/lib/env";
import { errorAttrs, log } from "./log";

// Shared runner of the automatic e-mail sequences (cart recovery, activation, inactivity, failed payment).
// Safe to run twice: the (user, kind, ref) row in email_log is claimed before sending. A claim left pending (crash,
// transient Resend error, save failure after the send) is taken over by a later run and resent with the same Resend
// idempotency key while that key is still valid; past that it is closed without sending.

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// A pending claim is abandoned once no run can still be working on it (runs stop at maxDuration, 5 min).
const STALE_CLAIM_MS = 15 * 60_000;
// Resend keeps an idempotency key for 24h. A pending claim is resent (same key) only inside that window, with a
// margin: within it a send that did go out is answered with the original e-mail, past it it could go out twice.
const RETRY_WINDOW_MS = 23 * 3_600_000;
// Candidate user ids bound per email_log history query (Postgres caps a statement at 65535 parameters).
const HISTORY_CHUNK = 1_000;

/** One person in one episode of a sequence. `since` (ms) is when the episode's clock started. */
export type SequenceCandidate = { userId: string; clerkId: string; ref: string; since: number };

export type Rendered = { subject: string; html: string; text: string };

export type EmailSequence<C extends SequenceCandidate> = {
  name: SequenceName;
  /** Marketing e-mails respect the opt-out (checked by `stillDue`) and carry the unsubscribe link and headers. */
  marketing: boolean;
  /** Everyone who may be in an episode now. Steps already sent and timing are filtered by the runner. */
  candidates: (now: number) => Promise<C[]>;
  /** Re-checked right before sending: the episode is still on (still unpaid, still not linked, not opted out...). */
  stillDue: (candidate: C) => Promise<boolean>;
  build: (candidate: C, step: number, contact: ClerkContact, unsubscribe: string | null) => Promise<Rendered>;
};

type EmailKind = (typeof emailLog.$inferSelect)["kind"];

export type SequenceResult = { sent: number; skipped: number; failed: number };

const key = (userId: string, ref: string) => `${userId}\u0000${ref}`;

/** Resend idempotency key, from internal ids only. Once-per-user sequences keep the historical `<name>-<user>-<step>` form. */
const idempotencyKey = (name: SequenceName, { userId, ref }: SequenceCandidate, step: number) =>
  `${name}-${userId}-${step}${ref ? `-${ref}` : ""}`;

/**
 * Sends the due step of each candidate's episode, at most `maxSends` e-mails (Resend's default rate limit is 2/s; the
 * rest is picked up by the next run). Missed steps are skipped, never sent in a burst (dueSequenceStep).
 */
export async function runSequence<C extends SequenceCandidate>(seq: EmailSequence<C>, now: number, maxSends: number): Promise<SequenceResult> {
  const result: SequenceResult = { sent: 0, skipped: 0, failed: 0 };
  const kinds = sequenceKinds(seq.name) as EmailKind[];
  const interval = numberEnv("EMAIL_SEND_INTERVAL_MS", 600);
  // Real clock, not the schedule timestamp: a replayed old run must not resend a key Resend no longer holds.
  const windowStart = new Date(Date.now() - RETRY_WINDOW_MS);
  const staleBefore = new Date(now - STALE_CLAIM_MS);

  // Unknown outcome past the idempotency window: a resend could duplicate it, so it stays unsent.
  const expired = await db
    .update(emailLog)
    .set({ status: "skipped" })
    .where(and(inArray(emailLog.kind, kinds), eq(emailLog.status, "pending"), lt(emailLog.sentAt, windowStart)))
    .returning({ userId: emailLog.userId, kind: emailLog.kind });
  for (const row of expired) log.warn("E-mail claim expired unconfirmed, not resending", { user_id: row.userId, kind: row.kind });

  if (maxSends <= 0) return result;
  const candidates = await seq.candidates(now);
  if (candidates.length === 0) return result;

  const sentSteps = new Map<string, number[]>();
  const retries = new Map<string, number>();
  // Episodes with a claim another run may still be working on: nothing is sent for them until it settles.
  const inFlight = new Set<string>();
  const userIds = [...new Set(candidates.map((c) => c.userId))];
  for (let i = 0; i < userIds.length; i += HISTORY_CHUNK) {
    const logged = await db
      .select({ userId: emailLog.userId, kind: emailLog.kind, ref: emailLog.ref, status: emailLog.status, attemptedAt: emailLog.attemptedAt })
      .from(emailLog)
      .where(and(inArray(emailLog.userId, userIds.slice(i, i + HISTORY_CHUNK)), inArray(emailLog.kind, kinds)));
    for (const row of logged) {
      const step = sequenceStepOfKind(seq.name, row.kind);
      if (!step) continue;
      const k = key(row.userId, row.ref);
      sentSteps.set(k, [...(sentSteps.get(k) ?? []), step]);
      if (row.status !== "pending") continue;
      if (row.attemptedAt < staleBefore) retries.set(k, step);
      else inFlight.add(k);
    }
  }

  const due = candidates
    .map((c) => {
      const k = key(c.userId, c.ref);
      // A later step is never sent alongside an unconfirmed one.
      if (inFlight.has(k)) return { c, step: null, retry: false };
      const retry = retries.get(k);
      if (retry) return { c, step: retry, retry: true };
      return { c, step: dueSequenceStep(SEQUENCES[seq.name], now - c.since, sentSteps.get(k) ?? []), retry: false };
    })
    .filter((d): d is { c: C; step: number; retry: boolean } => d.step !== null)
    .slice(0, maxSends);
  if (due.length === 0) return result;

  const contacts = await clerkContacts([...new Set(due.map((d) => d.c.clerkId))]);

  for (const { c, step, retry } of due) {
    const kind = sequenceKind(seq.name, step) as EmailKind;
    const row = and(eq(emailLog.userId, c.userId), eq(emailLog.kind, kind), eq(emailLog.ref, c.ref));
    const attrs = { sequence: seq.name, user_id: c.userId, step };
    // Pause before the final check, so an unsubscribe (or payment, or link) made during the pause still stops this send.
    if (result.sent + result.failed > 0 && interval > 0) await sleep(interval);
    // No longer due since the query ran: skip without claiming, nothing to send later either.
    if (!(await seq.stillDue(c))) {
      result.skipped++;
      continue;
    }

    const claimed = retry
      ? await db
          .update(emailLog)
          .set({ attemptedAt: sql`now()` })
          .where(and(row, eq(emailLog.status, "pending"), lt(emailLog.attemptedAt, staleBefore), gte(emailLog.sentAt, windowStart)))
          .returning()
      : await db.insert(emailLog).values({ userId: c.userId, kind, ref: c.ref }).onConflictDoNothing().returning();
    if (claimed.length === 0) continue;

    const contact = contacts.get(c.clerkId);
    if (!contact?.email) {
      result.skipped++; // gone from Clerk or no address: close the claim, there is no one to retry for
      await db.update(emailLog).set({ status: "skipped" }).where(row);
      log.info("Sequence e-mail skipped, no e-mail in Clerk", attrs);
      continue;
    }

    let resendId: string;
    try {
      const unsubscribe = seq.marketing ? unsubscribeUrl(c.userId) : null;
      const email = await seq.build(c, step, contact, unsubscribe);
      resendId = await sendEmail({
        to: contact.email,
        ...email,
        headers: seq.marketing ? unsubscribeHeaders(c.userId) : undefined,
        idempotencyKey: idempotencyKey(seq.name, c, step),
      });
    } catch (err) {
      // Retry whose first attempt Resend did accept, but rendered differently this time (a link or day count moved):
      // Resend refuses the reused key with a new payload. Nothing more goes out; record it as the send it was.
      if (retry && err instanceof EmailError && err.status === 409 && err.errorName === "invalid_idempotent_request") {
        result.sent++;
        await db.update(emailLog).set({ status: "sent" }).where(row);
        log.info("Sequence e-mail retry found the earlier send already accepted", attrs);
        continue;
      }
      result.failed++;
      if (err instanceof EmailError && err.isPermanent) {
        await db.update(emailLog).set({ status: "skipped" }).where(row);
        log.warn("Sequence e-mail refused, not retrying", { ...attrs, ...errorAttrs(err) });
        continue;
      }
      // Outcome unknown (Resend may have taken it): the claim stays pending and a later run resends with the same key.
      log.warn("Sequence e-mail failed, will retry next run", { ...attrs, ...errorAttrs(err) });
      continue;
    }

    // Resend accepted it: counted as sent even if saving that fails. The claim then stays pending, and the retry
    // (same idempotency key) gets this same e-mail back from Resend instead of sending another.
    result.sent++;
    try {
      await db.update(emailLog).set({ status: "sent", resendId }).where(row);
    } catch (err) {
      log.error("Sequence e-mail sent but not saved, a later run reconciles it", { ...attrs, ...errorAttrs(err) });
    }
  }

  if (result.sent || result.skipped || result.failed || expired.length) {
    log.info("Sequence done", { sequence: seq.name, ...result, expired: expired.length });
  }
  return result;
}
