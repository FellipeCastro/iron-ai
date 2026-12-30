import { Trophy } from "lucide-react";
import Link from "@/components/ui/link";
import type { SessionExercise } from "@/lib/data/types";
import { MUSCLE_LABEL, formatKg, plural } from "@/lib/format";
import { exerciseUrl } from "@/lib/routes";
import { cn } from "@/lib/utils";
import { Badge } from "./ui";

/** Exercises of a finished workout with one row per set, in the look of the Treinos cards, to read only. */
export function LoggedExercises({ exercises }: { exercises: SessionExercise[] }) {
  return (
    <ul className="grid grid-cols-[minmax(0,1fr)] gap-5">
      {exercises.map((e) => (
        <li key={e.id}>
          <Link href={exerciseUrl(e.id)} className="inline-flex items-center gap-2 text-[14px] leading-5 font-semibold hover:underline">
            {e.name}
            {e.sets[0]?.isExtra && <Badge>extra</Badge>}
          </Link>
          <p className="text-[12px] leading-4 text-muted-foreground tabular-nums">
            {MUSCLE_LABEL[e.muscleGroup]} · {e.sets.length} {plural(e.sets.length, "série", "séries")}
          </p>
          <ul className="mt-2 grid divide-y divide-divider rounded-xl bg-muted/60">
            {e.sets.map((s) => (
              <li key={s.position} className="flex h-10 items-center justify-between gap-3 px-3 text-[13px]">
                <span className="text-muted-foreground">{s.position}ª série</span>
                <span className={cn("inline-flex items-center gap-1.5 font-semibold tabular-nums", s.isPr && "text-record-foreground")}>
                  {s.isPr && <Trophy className="size-3.5" aria-label="recorde" />}
                  {s.reps} {plural(s.reps, "rep", "reps")}
                  {s.weight > 0 && ` × ${formatKg(s.weight)}`}
                </span>
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}
