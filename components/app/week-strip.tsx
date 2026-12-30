import type { WeekDay } from "@/lib/engine/story";
import { WEEKDAYS } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Monday to Sunday at a glance: trained (blue), missed (red), still planned (dashed) and rest days (no ring).
 * `started`: false before the first workout, when a past day cannot have been missed.
 */
export function WeekStrip({ days, started }: { days: WeekDay[]; started: boolean }) {
  return (
    <ul className="mt-4 grid grid-cols-7 sm:mt-6" aria-label="Dias da semana">
      {days.map((d) => {
        const { long } = WEEKDAYS[d.iso - 1];
        const missed = started && d.planned && d.past && !d.done;
        const state = d.done ? "treinou" : missed ? "não treinou" : d.planned && !d.past ? "treino previsto" : "descanso";
        return (
          <li key={d.date} className="flex flex-col items-center gap-1" title={`${long}: ${state}`}>
            <span
              aria-hidden
              className={cn(
                "flex size-8 items-center justify-center rounded-full border-[1.5px] border-transparent text-[13px] font-semibold sm:size-10 sm:text-[15px]",
                d.done
                  ? "border-activity bg-activity/10 text-activity-text"
                  : missed
                    ? "border-danger/60"
                    : d.planned && !d.past
                      ? "border-dashed border-subtle"
                      : "text-subtle",
              )}
            >
              {long[0]}
            </span>
            <span aria-hidden className={cn("text-[12px] leading-4 tabular-nums sm:text-[13px]", d.today ? "font-bold" : "text-muted-foreground")}>
              {Number(d.date.slice(8))}
            </span>
            <span className={cn("-mt-0.5 size-1 rounded-full", d.today && "bg-foreground")} aria-hidden />
            <span className="sr-only">
              {long}
              {d.today && " (hoje)"}: {state}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
