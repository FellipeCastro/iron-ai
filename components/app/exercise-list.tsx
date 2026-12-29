"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Sparkline } from "@/components/charts/sparkline";
import type { ExerciseSummary } from "@/lib/data/types";
import { MUSCLE_LABEL, formatDate, formatKg, formatSigned } from "@/lib/format";
import { ROUTINE_URL, exerciseUrl } from "@/lib/routes";
import type { MuscleGroup } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { SearchInput } from "./search-input";
import { Badge, EmptyState, panelClass } from "./ui";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Dumbbell, SearchX, TriangleAlert } from "lucide-react";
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
    return (
      <EmptyState
        className="mt-6 sm:mt-8"
        icon={Dumbbell}
        title="Nenhum exercício treinado ainda"
        description="Depois do primeiro treino, cada exercício aparece aqui com a carga atual, os recordes e o gráfico de evolução."
        action={
          <Button variant="outline" asChild>
            <Link href={ROUTINE_URL}>Ver meus treinos</Link>
          </Button>
        }
      />
    );
  }

  return (
    <>
      <div className="mt-6 sm:mt-8">
        <SearchInput
          label="Pesquisar exercício"
          placeholder="Pesquisar exercício"
          value={query}
          onValueChange={setQuery}
          onKeyDown={(e) => {
            // The list filters while typing: Enter only closes the phone keyboard.
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") setQuery("");
          }}
        />
      </div>

      <ToggleGroup
        type="single"
        variant="pill"
        size="auto"
        spacing={2}
        aria-label="Filtrar por grupo muscular"
        // Phones: one row that scrolls sideways, up to the screen edges.
        className="mt-3 max-sm:-mx-4 max-sm:w-[calc(100%+2rem)] max-sm:overflow-x-auto max-sm:px-4 max-sm:py-1 max-sm:[scrollbar-width:none] sm:mt-4 sm:flex-wrap"
        value={group}
        // Radix emits "" when the active option is clicked again: fall back to all.
        onValueChange={(v) => setGroup((v || "all") as MuscleGroup | "all")}
      >
        {[["all", exercises.length] as const, ...groups].map(([g, n]) => (
          <ToggleGroupItem key={g} value={g} className="h-10 gap-1.5 px-3.5 text-[14px]">
            {g === "all" ? "Todos" : MUSCLE_LABEL[g]}
            <span className="font-normal opacity-60">{n}</span>
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {list.length === 0 ? (
        <EmptyState
          className="mt-4 sm:mt-6"
          icon={SearchX}
          title="Nenhum exercício encontrado"
          description={query.trim() ? <>Nada corresponde a “{query.trim()}”{group === "all" ? "" : ` em ${MUSCLE_LABEL[group]}`}.</> : "Nenhum exercício neste grupo."}
          action={
            <Button
              variant="outline"
              onClick={() => {
                setQuery("");
                setGroup("all");
              }}
            >
              Limpar filtros
            </Button>
          }
        />
      ) : (
        <div className={cn(panelClass, "mt-4 overflow-hidden sm:mt-6")}>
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
                  <Link href={exerciseUrl(e.id)} className={cn(cols, "group px-4 py-3.5 transition-colors outline-none hover:bg-soft focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset active:bg-soft sm:px-5 sm:py-4")}>
                    <span className="flex min-w-0 flex-wrap items-center gap-2">
                      <span className="min-w-0">
                        <span className="line-clamp-2 text-[15px] leading-snug font-semibold">{e.name}</span>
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
