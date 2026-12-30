import { Trophy } from "lucide-react";
import type { LoggedSet } from "@/lib/data/types";
import { formatDate, formatKg, plural } from "@/lib/format";
import { Badge, Card, CardTitle } from "./ui";

/** Sets in a row with the same load go together, so the load is written once. */
function byWeight(sets: LoggedSet[]) {
  const groups: LoggedSet[][] = [];
  for (const s of sets) {
    if (groups.at(-1)?.[0].weight === s.weight) groups.at(-1)!.push(s);
    else groups.push([s]);
  }
  return groups;
}

/** Last workouts of an exercise: the date, then each load with one badge per set. On phones the date gets its own line. */
export function RecentWorkouts({ workouts, timeZone }: { workouts: { id: string; date: string; sets: LoggedSet[] }[]; timeZone: string }) {
  return (
    <Card className="mt-3 sm:mt-4">
      <CardTitle title="Últimos treinos" />
      <ul className="mt-1.5 divide-y divide-divider">
        {workouts.map((w) => (
          <li key={w.id} className="flex flex-col gap-1.5 py-3 last:pb-0 sm:flex-row sm:gap-4">
            <span className="w-16 shrink-0 text-[13px] leading-6 text-muted-foreground max-sm:leading-5">{formatDate(w.date, timeZone)}</span>
            <ul className="grid min-w-0 flex-1 gap-2">
              {byWeight(w.sets).map((group) => (
                <li key={group[0].position} className="flex items-start gap-2 sm:gap-4">
                  {group[0].weight > 0 && <span className="w-16 shrink-0 text-[14px] leading-6 font-bold tabular-nums">{formatKg(group[0].weight)}</span>}
                  <ul className="flex min-w-0 flex-wrap gap-1.5">
                    {group.map((s) => (
                      <li key={s.position} className="flex">
                        <Badge tone={s.isPr ? "record" : "neutral"} className="text-[12px] tabular-nums">
                          <span className="sr-only">{s.position}ª série: </span>
                          {s.isPr && <Trophy aria-label="recorde" />}
                          {s.reps} {plural(s.reps, "rep", "reps")}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </Card>
  );
}
