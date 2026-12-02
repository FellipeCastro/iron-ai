// "Na verdade a primeira foi 12x40 e a segunda 12x50": the user restates how an exercise of the workout went. This
// decides which logged sets to keep, replace or void so the exercise ends up exactly as stated, numbered 1, 2, 3…

export type DesiredSet = { weight: number | null; reps: number };
export type CurrentSet = { id: string; setPosition: number; weight: number; reps: number; isExtra: boolean; createdAt: Date };
export type RewriteRow = { position: number; weight: number; reps: number; isExtra: boolean };

/**
 * A set already right (same position, load, reps and extra flag) is kept. A set that changes is replaced by a row that
 * supersedes it and keeps its `created_at`; sets beyond the list are voided; missing ones are inserted (created_at null).
 * A null load keeps the one logged at that position, else the previous one in the list, else `fallbackWeight`.
 * `plannedSets`: null without a day (nothing is extra), else positions past it are extra (0 = exercise not in the day).
 */
export function planRewrite(current: CurrentSet[], desired: DesiredSet[], plannedSets: number | null, fallbackWeight: number) {
  const ordered = [...current].sort((a, b) => a.setPosition - b.setPosition);
  const target: RewriteRow[] = [];
  let lastWeight = fallbackWeight;
  desired.forEach((d, i) => {
    const weight = d.weight ?? ordered[i]?.weight ?? lastWeight;
    lastWeight = weight;
    const position = i + 1;
    target.push({ position, weight, reps: d.reps, isExtra: plannedSets === null ? false : position > plannedSets });
  });

  const voids: string[] = [];
  const inserts: (RewriteRow & { supersedesId: string | null; createdAt: Date | null })[] = [];
  target.forEach((t, i) => {
    const old = ordered[i];
    if (old && old.setPosition === t.position && old.weight === t.weight && old.reps === t.reps && old.isExtra === t.isExtra) return;
    if (old) voids.push(old.id);
    inserts.push({ ...t, supersedesId: old?.id ?? null, createdAt: old?.createdAt ?? null });
  });
  for (const old of ordered.slice(target.length)) voids.push(old.id);
  return { voids, inserts, target };
}
