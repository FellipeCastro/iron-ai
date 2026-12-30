import { ArrowRight, Trophy } from "lucide-react";
import type { Load } from "@/lib/engine/progression";
import { formatKg, formatSigned, plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card } from "./ui";

/** What changes from the current load to the target, or null when the target is lighter (nothing to climb). */
function stepText(from: Load, to: Load) {
  if (to.weight !== from.weight) return to.weight > from.weight ? formatSigned(to.weight - from.weight, " kg") : null;
  const reps = to.reps - from.reps;
  if (reps === 0) return "repetir";
  return reps > 0 ? formatSigned(reps, plural(reps, " rep", " reps")) : null;
}

/** "50 kg" with the reps below it; without weight, the reps are the value. */
function LoadValue({ label, load, record = false }: { label: string; load: Load; record?: boolean }) {
  const reps = `${load.reps} ${plural(load.reps, "rep", "reps")}`;
  return (
    <div className="min-w-0 text-center">
      <p className={cn("flex items-center justify-center gap-1 text-[12px] leading-4 sm:text-[13px]", record ? "text-record-foreground" : "text-muted-foreground")}>
        {record && <Trophy className="size-3.5" aria-hidden />}
        {label}
      </p>
      <p className="mt-1 text-[22px] leading-7 font-bold tracking-tight whitespace-nowrap tabular-nums max-[22.4rem]:text-[19px] sm:text-[26px] sm:leading-8">
        {load.weight > 0 ? formatKg(load.weight) : reps}
      </p>
      {load.weight > 0 && <p className="text-[12px] leading-4 text-muted-foreground tabular-nums sm:text-[13px]">{reps}</p>}
    </div>
  );
}

/** Top of the exercise page: the current load and the step to the next target or, out of the routine, the record. */
export function LoadStep({ current, target, record }: { current: Load; target?: Load; record: Load }) {
  const label = record.weight > 0 ? "Carga atual" : "Último treino";
  if (!target) {
    return (
      <Card className="mt-4 grid grid-cols-2 items-center gap-3 sm:mt-6">
        <LoadValue label={label} load={current} />
        <LoadValue label="Recorde" load={record} record />
      </Card>
    );
  }
  const step = stepText(current, target);
  return (
    <Card className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:mt-6">
      <LoadValue label={label} load={current} />
      <div className="flex flex-col items-center gap-1">
        <span className="flex size-9 items-center justify-center rounded-full bg-muted" aria-hidden>
          <ArrowRight className="size-4" />
        </span>
        {step && <span className="text-[12px] leading-4 font-semibold whitespace-nowrap tabular-nums sm:text-[13px]">{step}</span>}
      </div>
      <LoadValue label="Próxima meta" load={target} />
    </Card>
  );
}
