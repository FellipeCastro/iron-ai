import { task } from "@trigger.dev/sdk";
import { eq } from "drizzle-orm";
import { db, runAsBot, users } from "@/db/client";
import { rebuildTargets } from "@/lib/services/workout";
import { log } from "./log";

export type RebuildTargetsPayload = { userId: string; exerciseIds: string[] };

/**
 * Rebuilds the targets of some exercises after the inline rebuild failed (a routine save that removed sets: the
 * removals are committed, so the targets must catch up without waiting for the user's next set). The rebuild reads
 * the whole history and is guarded against concurrent writers, so running it again is always safe.
 */
export const rebuildTargetsTask = task({
  id: "rebuild-targets",
  machine: "micro",
  retry: {
    maxAttempts: 6,
    factor: 2,
    minTimeoutInMs: 2_000,
    maxTimeoutInMs: 120_000,
    randomize: true,
  },
  run: async ({ userId, exerciseIds }: RebuildTargetsPayload) => {
    const rebuilt = await runAsBot(userId, async () => {
      const user = await db.query.users.findFirst({
        where: eq(users.id, userId),
      });
      // The account was deleted meanwhile: nothing left to rebuild.
      if (!user) return false;
      await rebuildTargets(user, exerciseIds);
      return true;
    });
    if (!rebuilt) return { rebuilt: false };
    log.info("Targets rebuilt in background", {
      user_id: userId,
      exercise_count: exerciseIds.length,
    });
    return { rebuilt: true };
  },
  onFailure: async ({ payload }) => {
    // Retries exhausted: the next logged or edited set of these exercises still rebuilds them.
    log.error("Target rebuild failed for good", {
      user_id: payload.userId,
      exercise_count: payload.exerciseIds.length,
    });
  },
});
