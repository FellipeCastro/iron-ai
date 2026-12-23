import { sql } from "drizzle-orm";
import { serviceDb } from "@/db/client";

/** Throws when the database does not answer. A plain `select 1` as the owner: no table, no user data. */
export async function checkDatabase(): Promise<void> {
  await serviceDb.execute(sql`select 1`);
}
