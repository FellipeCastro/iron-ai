import type { ErrorEvent } from "@sentry/nextjs";

// Shared Sentry options: no PII. Workout texts, chat ids and request bodies never leave the app;
// errors are reported with their stack and route only. Disabled when no DSN is configured.

export const sentryOptions = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),
  environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
  sendDefaultPii: false,
  // `sendDefaultPii` no longer gates these in SDK v11 and every category defaults to on. Spans skip
  // `beforeSend`, so this is what keeps message texts out of DB query params, OpenAI spans, HTTP
  // bodies and stack-frame variables. Structure (queries, routes, models, tokens) is still recorded.
  dataCollection: {
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    genAI: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
  },
  // 100% of traces in dev, 10% in production; adjust to traffic volume. Runs started from a traced
  // request follow that request's decision, so a sampled Telegram message is traced end to end.
  tracesSampleRate: process.env.NODE_ENV === "development" ? 1.0 : 0.1,
  beforeSend: scrub,
  beforeBreadcrumb: (breadcrumb: { category?: string }) => (breadcrumb.category === "console" ? null : breadcrumb),
};

/**
 * The only `extra` fields that leave the app: what the payment alerts (trigger/stripe-events.ts) need to say who and
 * what they are about. Opaque ids, Stripe enum values and amounts; never add a field that can hold personal data.
 */
const ALLOWED_EXTRA = new Set([
  "event_id",
  "customer_id",
  "subscription_id",
  "charge_id",
  "dispute_id",
  "warning_id",
  "kept_subscription_id",
  "cancelled_subscription_ids",
  "reason",
  "fraud_type",
  "actionable",
  "amount",
  "refunded_amount",
  "cancelled",
]);

/** An id, enum value, number or flag (or a list of them). Free text, e-mails and objects are not. */
function isOpaque(value: unknown): boolean {
  if (Array.isArray(value)) return value.every(isOpaque);
  return typeof value === "number" || typeof value === "boolean" || (typeof value === "string" && /^[\w-]+$/.test(value));
}

/** Drizzle puts the query's parameters (message texts, names) after the SQL in its error message: only the SQL stays. */
const withoutQueryParams = (message: string) => message.replace(/\nparams:[\s\S]*$/, "");

export function scrub(event: ErrorEvent): ErrorEvent {
  delete event.user;
  if (event.message) event.message = withoutQueryParams(event.message);
  for (const exception of event.exception?.values ?? []) {
    if (exception.value) exception.value = withoutQueryParams(exception.value);
  }
  if (event.request) {
    delete event.request.data;
    delete event.request.cookies;
    delete event.request.headers;
    delete event.request.query_string;
  }
  const extra = Object.entries(event.extra ?? {}).filter(([key, value]) => ALLOWED_EXTRA.has(key) && isOpaque(value));
  if (extra.length > 0) event.extra = Object.fromEntries(extra);
  else delete event.extra;
  return event;
}
