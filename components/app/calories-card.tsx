"use client";

import { useState } from "react";
import { LineChart } from "@/components/charts/line-chart";
import type { Progress } from "@/lib/data";
import type { ProgressPeriod } from "@/lib/engine/progress";
import { formatKcal, formatSigned, plural } from "@/lib/format";
import { PERIOD_TEXT, PeriodTabs } from "./period-tabs";
import { Badge, Card, CardTitle } from "./ui";

type PeriodData = Pick<Progress["periods"][ProgressPeriod], "buckets" | "calories">;

/** Estimated calories of the workouts, for the period chosen in the card. */
export function CaloriesCard({ periods, className }: { periods: Record<ProgressPeriod, PeriodData>; className?: string }) {
  const [period, setPeriod] = useState<ProgressPeriod>("month");
  const { range, before } = PERIOD_TEXT[period];
  const { buckets, calories } = periods[period];
  return (
    <Card className={className}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <CardTitle title="Calorias" subtitle={range} />
        <PeriodTabs value={period} onChange={setPeriod} />
      </div>
      <div className="mt-4 mb-3 flex flex-wrap items-center gap-x-2 gap-y-1">
        <p className="text-[20px] leading-7 font-bold tracking-tight tabular-nums sm:text-[26px] sm:leading-8">{formatKcal(calories.total)}</p>
        {calories.change !== null && (
          <>
            <Badge tone={calories.change > 0 ? "good" : calories.change < 0 ? "warn" : "neutral"}>{formatSigned(calories.change, "%")}</Badge>
            <span className="text-[12px] text-muted-foreground">{before}</span>
          </>
        )}
      </div>
      <LineChart
        fromZero
        endLabel={false}
        dots={buckets.length <= 7}
        label={`Calorias estimadas, ${range.toLowerCase()}`}
        unit="kcal"
        points={buckets.map((b) => ({
          label: b.label,
          value: Math.round(b.calories),
          detail: `${b.sessions} ${plural(b.sessions, "treino", "treinos")}`,
        }))}
      />
    </Card>
  );
}
