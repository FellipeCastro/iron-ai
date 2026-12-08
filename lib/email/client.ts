import { requireEnv } from "@/lib/env";

// Thin Resend client over fetch (same approach as lib/telegram/client.ts): one call, test-stubbable through fetch.
// https://resend.com/docs/api-reference/emails/send-email

const RESEND_URL = "https://api.resend.com/emails";

export class EmailError extends Error {
  constructor(
    readonly status: number,
    readonly errorName: string,
  ) {
    super(`Resend send failed (${status}): ${errorName}`);
    this.name = "EmailError";
  }

  /** The message itself was refused (invalid address, bad payload): retrying the same send will never work. */
  get isPermanent() {
    return this.status === 400 || this.status === 422;
  }
}

export type SendEmail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
  /** Resend keeps it for 24h: a retry with the same key never sends twice. Build it from internal ids, never the address. */
  idempotencyKey?: string;
};

/** Sends one e-mail from EMAIL_FROM. Returns Resend's e-mail id; throws EmailError on a refused or failed call. */
export async function sendEmail({ to, subject, html, text, headers, idempotencyKey }: SendEmail): Promise<string> {
  let res: Response;
  try {
    res = await fetch(RESEND_URL, {
      method: "POST",
      headers: {
        authorization: `Bearer ${requireEnv("RESEND_API_KEY")}`,
        "content-type": "application/json",
        ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: requireEnv("EMAIL_FROM"),
        // Optional: where replies go when the From inbox is not read (the e-mails invite a reply).
        ...(process.env.EMAIL_REPLY_TO ? { reply_to: process.env.EMAIL_REPLY_TO } : {}),
        to: [to],
        subject,
        html,
        text,
        headers,
      }),
    });
  } catch {
    throw new EmailError(0, "network_error"); // transient
  }
  const json = (await res.json().catch(() => ({}))) as { id?: string; name?: string };
  if (!res.ok || !json.id) throw new EmailError(res.status, json.name ?? res.statusText);
  return json.id;
}
