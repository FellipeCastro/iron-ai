import { createClerkClient } from "@clerk/backend";
import { requireEnv } from "@/lib/env";

// Clerk's Backend API for code that runs outside Next.js (Trigger.dev tasks). Inside the web app use
// `clerkClient` from @clerk/nextjs/server.

let client: ReturnType<typeof createClerkClient> | null = null;

export function clerkBackend() {
  client ??= createClerkClient({ secretKey: requireEnv("CLERK_SECRET_KEY") });
  return client;
}

export type ClerkContact = { email: string | null; firstName: string | null };

/** E-mail and first name of each Clerk user, looked up in batches of 100. Users missing from Clerk are left out. */
export async function clerkContacts(clerkIds: string[]): Promise<Map<string, ClerkContact>> {
  const contacts = new Map<string, ClerkContact>();
  for (let i = 0; i < clerkIds.length; i += 100) {
    const batch = clerkIds.slice(i, i + 100);
    const { data } = await clerkBackend().users.getUserList({ userId: batch, limit: 100 });
    for (const u of data) {
      const email = u.primaryEmailAddress?.emailAddress ?? u.emailAddresses[0]?.emailAddress ?? null;
      contacts.set(u.id, { email, firstName: u.firstName });
    }
  }
  return contacts;
}
