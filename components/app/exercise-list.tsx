"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Sparkline } from "@/components/charts/sparkline";
import type { ExerciseSummary } from "@/lib/data/types";
import { MUSCLE_LABEL, formatDate, formatKg, formatSigned } from "@/lib/format";
import { exerciseUrl } from "@/lib/routes";
import type { MuscleGroup } from "@/db/schema";
import { SearchIcon } from "./icons";
import { Input } from "@/components/ui/input";
import { Badge, panelClass } from "./ui";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Mobile shows name, load and change; the trend and date columns appear from sm up.
const cols = "grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-4 sm:grid-cols-[minmax(0,1fr)_90px_90px_110px_120px] sm:gap-x-5";

export function ExerciseList({ exercises, timeZone }: { exercises: ExerciseSummary[]; timeZone: string }) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<MuscleGroup | "all">("all");

  // Filter buttons: the muscle groups that have exercises, with their counts, in first-seen order.
  const groups = useMemo(() => {
    const counts = new Map<MuscleGroup, number>();
    for (const e of exercises) counts.set(e.muscleGroup, (counts.get(e.muscleGroup) ?? 0) + 1);
    return [...counts];
  }, [exercises]);

  const list = useMemo(() => {
    const q = normalize(query.trim());
    return exercises.filter(
      (e) => (group === "all" || e.muscleGroup === group) && (!q || normalize(e.name).includes(q) || normalize(MUSCLE_LABEL[e.muscleGroup]).includes(q)),
    );
  }, [exercises, query, group]);

  // Exercises trained in the latest workout (same day as the most recent one) get their date highlighted.
  const latestDay = useMemo(() => exercises.reduce((max, e) => (e.lastTrainedAt > max ? e.lastTrainedAt : max), "").slice(0, 10), [exercises]);

  if (exercises.length === 0) {
    return <p className="mt-10 text-[15px] text-muted-foreground">Os exercícios aparecem aqui depois do primeiro treino.</p>;
  }

  return (
    <>
      <label className="relative mt-8 block">
        <span className="sr-only">Pesquisar exercício</span>
        <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-subtle" />
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Pesquisar exercício (ex.: supino)"
          className="pl-11"
        />
      </label>

      <ToggleGroup
        type="single"
        variant="pill"
        size="auto"
        spacing={2}
        aria-label="Filtrar por grupo muscular"
        className="mt-4 flex-wrap"
        value={group}
        // Radix emits "" when the active option is clicked again: fall back to all.
        onValueChange={(v) => setGroup((v || "all") as MuscleGroup | "all")}
      >
        {[["all", exercises.length] as const, ...groups].map(([g, n]) => (
          <ToggleGroupItem key={g} value={g} className="h-9 gap-1.5 px-3.5 text-[14px]">
            {g === "all" ? "Todos" : MUSCLE_LABEL[g]}
            <span className="font-normal opacity-60">{n}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {list.length === 0 ? (
        <p className="mt-10 text-[15px] text-muted-foreground">
          {query.trim() ? <>Nenhum exercício encontrado para “{query.trim()}”.</> : "Nenhum exercício neste grupo."}
        </p>
      ) : (
        <div className={cn(panelClass, "mt-6 overflow-hidden")}>
          <div
            aria-hidden
            className={cn(cols, "border-b bg-soft px-5 py-3 text-[12px] font-semibold tracking-wider text-muted-foreground uppercase max-sm:hidden")}
          >
            <span>Exercício</span>
            <span className="text-right">Carga</span>
            <span className="text-right">30 dias</span>
            <span className="text-right">Tendência</span>
            <span className="text-right">Último treino</span>
          </div>
          <ul className="divide-y divide-divider">
            {list.map((e) => {
              const latest = latestDay !== "" && e.lastTrainedAt.slice(0, 10) === latestDay;
              return (
                <li key={e.id}>
                  <Link href={exerciseUrl(e.id)} className={cn(cols, "group px-5 py-4 transition-colors hover:bg-soft")}>
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="min-w-0">
                        <span className="block truncate text-[15px] font-semibold">{e.name}</span>
                        <span className="block text-[13px] text-muted-foreground">{MUSCLE_LABEL[e.muscleGroup]}</span>
                      </span>
                      {e.stagnant && (
                        <Badge tone="warn">
                          <TriangleAlert aria-hidden /> Estagnado
                        </Badge>
                      )}
                    </span>
                    <span className="text-right text-[16px] font-bold tabular-nums">{formatKg(e.currentWeight)}</span>
                    <span className={cn("text-right text-[14px] tabular-nums", e.weightChange30d > 0 ? "font-semibold text-success" : "text-subtle")}>
                      {e.weightChange30d > 0 ? formatSigned(e.weightChange30d, " kg") : "—"}
                      <span className="sr-only"> em 30 dias</span>
                    </span>
                    <span className="flex justify-end max-sm:hidden">
                      <Sparkline values={e.trend} values2={e.trendReps} className="h-8 w-24" />
                    </span>
                    <span className="flex items-center justify-end gap-2 text-right text-[14px] text-muted-foreground max-sm:hidden">
                      {latest && <span className="size-1.5 rounded-full bg-activity" aria-label="último treino" />}
                      <span className={cn(latest && "font-semibold text-activity-text")}>{formatDate(e.lastTrainedAt, timeZone)}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </>
  );
}
