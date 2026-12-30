"use client";

import Link from "@/components/ui/link";
import { useMemo, useState } from "react";
import type { ExerciseSummary } from "@/lib/data/types";
import { MUSCLE_LABEL, formatDate } from "@/lib/format";
import { ROUTINE_URL, exerciseUrl } from "@/lib/routes";
import type { MuscleGroup } from "@/db/schema";
import { Button } from "@/components/ui/button";
import { SearchInput } from "./search-input";
import { Badge, EmptyState, panelClass } from "./ui";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Dumbbell, SearchX, TriangleAlert } from "lucide-react";
import { cn } from "@/lib/utils";

const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function ExerciseList({ exercises, timeZone }: { exercises: ExerciseSummary[]; timeZone: string }) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<MuscleGroup | "all">("all");

  // Filter: the muscle groups that have exercises, in first-seen order.
  const groups = useMemo(() => [...new Set(exercises.map((e) => e.muscleGroup))], [exercises]);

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
        className="mt-4 sm:mt-6"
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
      <div className="mt-4 sm:mt-6">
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
        variant="tab"
        size="auto"
        spacing={5}
        aria-label="Filtrar por grupo muscular"
        // Phones: one row that scrolls sideways, up to the screen edges.
        className="mt-1 rounded-none max-sm:-mx-4 max-sm:w-[calc(100%+2rem)] max-sm:overflow-x-auto max-sm:px-4 max-sm:[scrollbar-width:none] sm:flex-wrap"
        value={group}
        // Radix emits "" when the active option is clicked again: fall back to all.
        onValueChange={(v) => setGroup((v || "all") as MuscleGroup | "all")}
      >
        {(["all", ...groups] as const).map((g) => (
          <ToggleGroupItem key={g} value={g} className="h-10">
            {g === "all" ? "Todos" : MUSCLE_LABEL[g]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>

      {list.length === 0 ? (
        <EmptyState
          className="mt-2"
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
        <>
          <div aria-hidden className="mt-2 mb-2 flex justify-between px-3.5 text-[12px] text-muted-foreground sm:px-4">
            <span>Exercício</span>
            <span>Último treino</span>
          </div>
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
            {list.map((e) => {
              const latest = latestDay !== "" && e.lastTrainedAt.slice(0, 10) === latestDay;
              return (
                <li key={e.id}>
                  <Link
                    href={exerciseUrl(e.id)}
                    className={cn(
                      panelClass,
                      "flex h-full items-center justify-between gap-3 rounded-2xl px-3.5 py-3 transition-colors outline-none hover:bg-soft focus-visible:ring-[3px] focus-visible:ring-ring/50 active:bg-soft sm:px-4",
                    )}
                  >
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-[14px] leading-5 font-semibold">{e.name}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] leading-4 text-muted-foreground">
                        {MUSCLE_LABEL[e.muscleGroup]}
                        {e.stagnant && (
                          <Badge tone="warn">
                            <TriangleAlert aria-hidden /> Estagnado
                          </Badge>
                        )}
                      </span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5 text-[13px] whitespace-nowrap text-muted-foreground">
                      {latest && <span className="size-1.5 rounded-full bg-activity" aria-label="último treino" />}
                      <span className={cn(latest && "font-semibold text-activity-text")}>{formatDate(e.lastTrainedAt, timeZone)}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </>
  );
}
