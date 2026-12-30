"use client";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { ProgressPeriod } from "@/lib/engine/progress";

export const PERIOD_TEXT: Record<ProgressPeriod, { label: string; range: string; before: string }> = {
  week: { label: "Semana", range: "Últimos 7 dias", before: "vs. 7 dias antes" },
  month: { label: "Mês", range: "Últimas 4 semanas", before: "vs. 4 semanas antes" },
  quarter: { label: "3 meses", range: "Últimas 13 semanas", before: "vs. 13 semanas antes" },
  year: { label: "Ano", range: "Últimos 12 meses", before: "vs. 12 meses antes" },
};

export function PeriodTabs({ value, onChange }: { value: ProgressPeriod; onChange: (period: ProgressPeriod) => void }) {
  return (
    <ToggleGroup
      type="single"
      variant="segmented"
      size="auto"
      spacing={1}
      aria-label="Período"
      value={value}
      // Radix emits "" when the active option is clicked again; one option must stay selected.
      onValueChange={(v) => v && onChange(v as ProgressPeriod)}
      className="w-full rounded-full bg-muted p-1 sm:w-auto"
    >
      {Object.entries(PERIOD_TEXT).map(([period, { label }]) => (
        <ToggleGroupItem key={period} value={period} className="min-w-fit flex-1 sm:flex-none">
          {label}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
