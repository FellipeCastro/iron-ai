"use client";

import { useState } from "react";
import { LineChart } from "@/components/charts/line-chart";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ChartLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, EmptyState } from "./ui";

export type ExerciseChartPoint = { t: number; label: string; maxWeight: number; maxWeightReps: number; bestE1rm: number; calories: number; isPr: boolean };

const metrics = {
  maxWeight: {
    label: "Carga máxima",
    unit: "kg",
    help: "Maior carga de cada treino.",
    secondary: { key: "maxWeightReps", label: "Repetições", unit: "reps" },
    records: true,
  },
  bestE1rm: { label: "1RM estimado", unit: "kg", help: "Máximo estimado para 1 rep.", records: true },
  calories: { label: "Calorias", unit: "kcal", help: "Estimativa por treino.", records: false },
} as const satisfies Record<
  string,
  { label: string; unit: string; help: string; records: boolean; secondary?: { key: keyof ExerciseChartPoint; label: string; unit: string } }
>;

const periods = [
  { label: "30 dias", days: 30 },
  { label: "90 dias", days: 90 },
  { label: "Tudo", days: null },
] as const;

type Metric = keyof typeof metrics;

export function ExerciseChart({ points, now }: { points: ExerciseChartPoint[]; now: number }) {
  const [metric, setMetric] = useState<Metric>("maxWeight");
  const [period, setPeriod] = useState<(typeof periods)[number]["label"]>("90 dias");

  const days = periods.find((p) => p.label === period)!.days;
  const visible = days === null ? points : points.filter((p) => p.t >= now - days * 86_400_000);
  const m = metrics[metric];
  const secondary = "secondary" in m ? m.secondary : undefined;

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented options={Object.keys(metrics) as Metric[]} value={metric} onChange={setMetric} label={(k) => metrics[k].label} />
        <Segmented options={periods.map((p) => p.label)} value={period} onChange={setPeriod} label={(k) => k} />
      </div>
      <p className="mt-3 border-t border-dashed pt-3 text-[13px] text-muted-foreground">{m.help}</p>
      <div className="mt-2">
        {visible.length >= 2 ? (
          <LineChart
            label={`${m.label} por treino`}
            name={m.label}
            unit={m.unit}
            secondary={secondary && { name: secondary.label, unit: secondary.unit }}
            points={visible.map((p) => ({ label: p.label, value: p[metric], value2: secondary ? p[secondary.key] : undefined, record: m.records && p.isPr }))}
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
    </Card>
  );
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  label: (v: T) => string;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="segmented"
      size="auto"
      spacing={1}
      value={value}
      // Radix emits "" when the active option is clicked again; one option must stay selected.
      onValueChange={(v) => v && onChange(v as T)}
      className="w-full overflow-x-auto rounded-lg bg-muted p-1 sm:w-auto"
    >
      {options.map((o) => (
        <ToggleGroupItem key={o} value={o} className="flex-1 sm:flex-none">
          {label(o)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
