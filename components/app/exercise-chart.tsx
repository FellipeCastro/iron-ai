"use client";

import { ChartLine, Trophy } from "lucide-react";
import { useState } from "react";
import { LineChart } from "@/components/charts/line-chart";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { formatSigned } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Badge, Card, CardTitle, EmptyState } from "./ui";

/** `record`: the workout of the current personal record. */
export type ExerciseChartPoint = { t: number; label: string; weight: number; reps: number; record: boolean };

const periods = [
  { label: "30 dias", days: 30, range: "em 30 dias" },
  { label: "90 dias", days: 90, range: "em 90 dias" },
  { label: "1 ano", days: 365, range: "em 1 ano" },
  { label: "Tudo", days: null, range: "desde o início" },
] as const;

type Period = (typeof periods)[number]["label"];

/** The load of each workout, or the reps for an exercise done without weight. */
export function ExerciseChart({ points, now, record, stagnant }: { points: ExerciseChartPoint[]; now: number; record?: string; stagnant: boolean }) {
  const [period, setPeriod] = useState<Period>("90 dias");
  const { days, range } = periods.find((p) => p.label === period)!;
  const visible = days === null ? points : points.filter((p) => p.t >= now - days * 86_400_000);

  const bodyweight = points.every((p) => p.weight === 0);
  const unit = bodyweight ? "reps" : "kg";
  const valueOf = (p: ExerciseChartPoint) => (bodyweight ? p.reps : p.weight);
  const gain = visible.length >= 2 ? valueOf(visible.at(-1)!) - valueOf(visible[0]) : 0;
  const status = stagnant ? "Sem progresso há 3 treinos" : gain > 0 ? `${formatSigned(gain, ` ${unit}`)} ${range}` : null;

  return (
    <>
      <ToggleGroup
        type="single"
        variant="segmented"
        size="auto"
        spacing={1}
        aria-label="Período"
        value={period}
        // Radix emits "" when the active option is clicked again; one option must stay selected.
        onValueChange={(v) => v && setPeriod(v as Period)}
        className="mt-3 w-full rounded-full bg-card/60 p-1 sm:mt-4"
      >
        {periods.map(({ label }) => (
          <ToggleGroupItem key={label} value={label} className="min-w-fit flex-1">
            {label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      <Card className="mt-3 sm:mt-4">
        <CardTitle
          title={bodyweight ? "Repetições" : "Carga"}
          action={
            record && (
              <Badge tone="record">
                <Trophy aria-label="Recorde" /> {record}
              </Badge>
            )
          }
        />
        <div className="mt-4">
          {visible.length >= 2 ? (
            <LineChart
              label={`${bodyweight ? "Repetições" : "Carga máxima"} por treino, ${range}`}
              unit={unit}
              legend={false}
              endLabel={false}
              points={visible.map((p) => ({ label: p.label, value: valueOf(p), detail: bodyweight ? undefined : `${p.reps} reps`, record: p.record }))}
            />
          ) : (
            <EmptyState
              icon={ChartLine}
              title="Ainda não dá para traçar a evolução"
              description={points.length >= 2 ? "Há poucos treinos neste período." : "O gráfico aparece a partir do segundo treino com este exercício."}
              action={
                points.length >= 2 && (
                  <Button variant="outline" onClick={() => setPeriod("Tudo")}>
                    Ver todo o período
                  </Button>
                )
              }
              className="min-h-[180px] justify-center bg-soft sm:min-h-[220px]"
            />
          )}
        </div>
        {status && (
          <p className={cn("mt-3 rounded-xl px-3 py-2 text-center text-[12px] leading-4 sm:text-[13px] font-semibold", stagnant ? "bg-danger-bg text-danger" : "bg-success-bg text-success")}>
            {status}
          </p>
        )}
      </Card>
    </>
  );
}
