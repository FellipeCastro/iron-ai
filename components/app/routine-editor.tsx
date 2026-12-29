"use client";

import { toast } from "sonner";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useId, useMemo, useState, useTransition } from "react";
import { saveRoutineAction } from "@/app/(app)/actions";
import type { DayLetter, ExerciseRef, Routine, RoutineDay } from "@/lib/data/types";
import { MUSCLE_LABEL, formatKg } from "@/lib/format";
import {
  applyRenamed,
  isDirty,
  newExercise,
  nextFreeLetter,
  removeDayAndReletter,
  removeSetEverywhere,
  resizeSets,
  routineSavePayload,
  searchExcluding,
  startingDays,
  withoutRemovals,
} from "@/lib/routine-editor";
import { DAY_LETTERS, MAX_PLANNED_SETS } from "@/lib/routine-rules";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ExerciseSearch } from "./exercise-search";
import { ListPlus, Repeat } from "lucide-react";
import { GripIcon, MinusIcon, PlusIcon, TrashIcon } from "./icons";
import { NameField } from "./name-field";
import { SortableRow } from "./sortable-row";
import { Card, CardTitle, EmptyState } from "./ui";
import { cn } from "@/lib/utils";

export function RoutineEditor({ initial, catalog }: { initial: Routine; catalog: ExerciseRef[] }) {
  const [days, setDays] = useState<RoutineDay[]>(() => startingDays(initial.days));
  const [saved, setSaved] = useState<RoutineDay[]>(initial.days);
  // The routine version this draft was edited from: a save based on an older one is rejected (see saveRoutine).
  const [version, setVersion] = useState(initial.version);
  const [selected, setSelected] = useState<DayLetter>(initial.nextLetter);
  const [query, setQuery] = useState("");
  const [saving, startTransition] = useTransition();
  // Stable id so the server and client render the same DndDescribedBy-* aria ids (avoids a hydration mismatch).
  const dndId = useId();

  const day = days.find((d) => d.letter === selected) ?? days[0];
  const dirty = isDirty(days, startingDays(saved));

  const results = useMemo(() => searchExcluding(catalog, new Set(day.exercises.map((e) => e.id)), query), [query, catalog, day]);

  function updateDay(fn: (d: RoutineDay) => RoutineDay) {
    setDays((all) => all.map((d) => (d.letter === day.letter ? fn(d) : d)));
  }

  // A small distance threshold keeps clicks on the name input and the +/- buttons from starting a drag.
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    updateDay((d) => {
      const from = d.exercises.findIndex((e) => e.id === active.id);
      const to = d.exercises.findIndex((e) => e.id === over.id);
      return from < 0 || to < 0 ? d : { ...d, exercises: arrayMove(d.exercises, from, to) };
    });
  }

  function renameExercise(index: number, name: string) {
    updateDay((d) => ({
      ...d,
      exercises: d.exercises.map((e, i) => (i === index ? { ...e, name } : e)),
    }));
  }

  /** Catalog exercises matching what is being typed, excluding the ones already in this day. */
  function suggestionsFor(id: string, name: string) {
    return searchExcluding(catalog, new Set(day.exercises.filter((x) => x.id !== id).map((x) => x.id)), name);
  }

  /** Swap a row for a saved exercise, keeping its number of sets. */
  function replaceExercise(index: number, ref: ExerciseRef) {
    updateDay((d) => ({
      ...d,
      exercises: d.exercises.map((e, i) => (i === index ? newExercise(ref, e.plannedSets) : e)),
    }));
  }

  function setSets(index: number, sets: number) {
    updateDay((d) => ({
      ...d,
      exercises: d.exercises.map((e, i) => (i === index ? resizeSets(e, sets) : e)),
    }));
  }

  /** Deletes one set of an exercise, in every day that has it: the later sets move up with their targets, from the next workout on. */
  function deleteSet(index: number, set: number) {
    setDays((all) => removeSetEverywhere(all, day.letter, index, set));
  }

  function addExercise(ref: ExerciseRef) {
    updateDay((d) => ({
      ...d,
      exercises: [newExercise(ref), ...d.exercises],
    }));
    setQuery("");
  }

  function addDay() {
    const letter = nextFreeLetter(days);
    if (!letter) return;
    setDays([...days, { letter, title: "Novo treino", exercises: [] }]);
    setSelected(letter);
  }

  function removeDay() {
    const rest = removeDayAndReletter(days, day.letter);
    setDays(rest);
    setSelected(rest[0].letter);
  }

  function save() {
    startTransition(async () => {
      // The editor is disabled while this runs (fieldset below), so `days` is still the draft when it returns.
      const result = await saveRoutineAction(routineSavePayload(days, saved), { baseVersion: version });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      const next = withoutRemovals(applyRenamed(days, result.data.renamed));
      setDays(next);
      setSaved(next);
      setVersion(result.data.version);
      toast.success("Treinos salvos");
    });
  }

  return (
    <>
      {/* Locked while a save is pending: an edit made meanwhile would be overwritten by the saved draft. */}
      <fieldset disabled={saving} className="contents">
      <Tabs value={day.letter} onValueChange={(v) => setSelected(v as DayLetter)} className="contents">
      {/* Rotation */}
      <Card dark className="mt-4 sm:mt-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4">
          <CardTitle dark title="Rodízio" subtitle="Ordem fixa dos treinos" icon={Repeat} />
          <TabsList aria-label="Treinos" className="gap-1.5 bg-transparent p-0 pt-2 group-data-[orientation=horizontal]/tabs:h-auto sm:gap-2">
            {days.map((d, i) => (
              <div key={d.letter} className="flex items-center gap-1.5 sm:gap-2">
                {i > 0 && <span className="text-[13px] text-white/30 sm:text-[16px]" aria-hidden>→</span>}
                <TabsTrigger
                  value={d.letter}
                  className="size-10 flex-none shrink-0 rounded-lg border border-white/10 bg-white/5 px-0 text-[16px] font-bold text-white hover:bg-white/10 data-[state=active]:border-white data-[state=active]:bg-white data-[state=active]:text-surface-dark group-data-[variant=default]/tabs-list:data-[state=active]:shadow-none"
                >
                  {d.letter}
                  {d.letter === initial.nextLetter && (
                    <span className="absolute -top-2 -right-3 rounded-md bg-brand px-1.5 py-0.5 text-[10px] leading-none font-semibold text-white">
                      próximo
                    </span>
                  )}
                </TabsTrigger>
              </div>
            ))}
            {days.length < DAY_LETTERS.length && (
              <Button
                variant="outline"
                size="icon"
                onClick={addDay}
                aria-label="Adicionar treino"
                className="ml-1 rounded-lg border-dashed border-white/20 bg-transparent text-white/60 hover:bg-white/10 hover:text-white sm:ml-2"
              >
                <PlusIcon className="size-5" />
              </Button>
            )}
          </TabsList>
        </div>
      </Card>

      {/* Selected day: one panel per tab; Radix renders only the active one. */}
      {days.map((tab) => (
      <TabsContent key={tab.letter} value={tab.letter}>
      {tab.letter === day.letter && (
      <Card className="mt-3 p-3 sm:mt-4 sm:p-5">
        <div className="flex items-center gap-2 sm:gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-surface-dark text-[18px] font-bold text-white">
            {day.letter}
          </span>
          <label className="min-w-0 flex-1">
            <span className="sr-only">Nome do treino</span>
            <input
              value={day.title}
              placeholder="Nome do treino"
              enterKeyHint="done"
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              onChange={(e) => updateDay((d) => ({ ...d, title: e.target.value }))}
              className="w-full rounded-md border border-transparent bg-transparent px-2 py-1.5 text-[18px] font-bold tracking-tight outline-none placeholder:text-faint hover:border-border focus:border-ring focus:ring-[3px] focus:ring-ring/15 sm:text-[20px]"
            />
          </label>
          {days.length > 1 && (
            <Button variant="outline" onClick={removeDay} className="shrink-0 px-3 sm:px-4">
              <TrashIcon className="size-4 text-danger" aria-hidden /> <span className="sr-only sm:not-sr-only">Remover treino</span>
            </Button>
          )}
        </div>

        {/* Add exercise */}
        <ExerciseSearch className="mt-3" query={query} onQueryChange={setQuery} results={results} onPick={addExercise} />

        {day.exercises.length === 0 ? (
          <EmptyState
            className="mt-3 bg-soft"
            icon={ListPlus}
            title="Monte este treino"
            description="Busque um exercício no campo acima e toque nele para adicionar. Depois é só ajustar as séries."
          />
        ) : (
          <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={day.exercises.map((e) => e.id)} strategy={verticalListSortingStrategy}>
              <ol className="mt-3 grid gap-2">
                {day.exercises.map((e, i) => (
                  <SortableRow key={e.id} id={e.id}>
                    {(handle) => (
                      <>
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                          <div className="flex min-w-0 basis-full items-start gap-1 sm:basis-0 sm:flex-1 sm:items-center sm:gap-2">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Arrastar ${e.name} para reordenar`}
                              title="Arraste para reordenar"
                              className="-ml-2 w-9 cursor-grab touch-none text-subtle hover:text-muted-foreground active:cursor-grabbing"
                              {...handle}
                            >
                              <GripIcon className="size-5" />
                            </Button>
                            <span className="w-5 shrink-0 pt-2 text-center text-[14px] font-semibold text-subtle sm:pt-0">{i + 1}</span>
                            <div className="ml-1 min-w-0 flex-1">
                              <label>
                                <span className="sr-only">Nome do exercício</span>
                                <NameField
                                  value={e.name}
                                  onChange={(name) => renameExercise(i, name)}
                                  suggestions={suggestionsFor(e.id, e.name)}
                                  onPick={(ref) => replaceExercise(i, ref)}
                                />
                              </label>
                              <p className="-mt-1 text-[12px] leading-4 text-muted-foreground">{MUSCLE_LABEL[e.muscleGroup]}</p>
                            </div>
                          </div>

                          <div role="group" className="flex items-center gap-1 rounded-lg bg-muted max-sm:flex-1 sm:p-0.5 max-sm:justify-between" aria-label={`Séries de ${e.name}`}>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => setSets(i, e.plannedSets - 1)}
                              disabled={e.plannedSets <= 1}
                              aria-label="Menos uma série"
                              className="h-10 w-11 hover:bg-white disabled:opacity-30 sm:size-9 dark:hover:bg-white/10"
                            >
                              <MinusIcon className="size-4" />
                            </Button>
                            <span className="w-16 text-center text-[13px] font-semibold tabular-nums" aria-live="polite">
                              {e.plannedSets} {e.plannedSets === 1 ? "série" : "séries"}
                            </span>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => setSets(i, e.plannedSets + 1)}
                              disabled={e.plannedSets >= MAX_PLANNED_SETS}
                              aria-label="Mais uma série"
                              className="h-10 w-11 hover:bg-white disabled:opacity-30 sm:size-9 dark:hover:bg-white/10"
                            >
                              <PlusIcon className="size-4" />
                            </Button>
                          </div>

                          <div className="flex items-center gap-1 max-sm:ml-auto">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Remover ${e.name}`}
                              title={`Remover ${e.name}`}
                              onClick={() =>
                                updateDay((d) => ({
                                  ...d,
                                  exercises: d.exercises.filter((x) => x.id !== e.id),
                                }))
                              }
                              className="text-subtle hover:bg-danger-bg hover:text-danger"
                            >
                              <TrashIcon className="size-4" />
                            </Button>
                          </div>
                        </div>

                        <ul className="mt-2 grid max-sm:divide-y max-sm:rounded-md max-sm:border sm:grid-cols-2 sm:gap-1.5 lg:grid-cols-3">
                          {Array.from({ length: e.plannedSets }, (_, s) => {
                            const t = e.targets.find((x) => x.position === s + 1);
                            return (
                              <li key={s} className={cn("flex h-10 items-center gap-3 pl-3 sm:rounded-md sm:border", t ? "sm:bg-soft" : "border-dashed")}>
                                <span className="text-[13px] text-muted-foreground">{s + 1}ª série</span>
                                <span className={cn("ml-auto text-[13px] tabular-nums", t ? "font-semibold" : "text-muted-foreground", e.plannedSets === 1 && "pr-3")}>
                                  {t ? `${t.reps} reps × ${formatKg(t.weight)}` : "Meta a definir"}
                                </span>
                                {e.plannedSets > 1 && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => deleteSet(i, s)}
                                    aria-label={`Remover a ${s + 1}ª série de ${e.name}`}
                                    title="Remover série"
                                    className="-ml-2 size-10 text-subtle hover:bg-danger-bg hover:text-danger"
                                  >
                                    <TrashIcon className="size-3.5" />
                                  </Button>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </>
                    )}
                  </SortableRow>
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        )}

        <p className="mt-3 border-t border-dashed pt-3 text-[12px] text-subtle">
          As metas de cada série são atualizadas automaticamente: bateu a meta, +1 rep; chegou a 12, a carga sobe e as reps voltam para 6.
        </p>
      </Card>
      )}
      </TabsContent>
      ))}
      </Tabs>
      </fieldset>

      {/* Save bar */}
      {dirty && (
        <div className="sticky bottom-[calc(var(--bottom-nav-height)+0.75rem)] z-20 mt-3 flex flex-col gap-2 rounded-lg border border-white/10 bg-surface-dark p-3 text-white sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:pl-4 lg:bottom-6 shadow-[0_10px_30px_rgba(0,0,0,0.25)]">
          <span role="status" className="text-[13px] font-medium max-sm:text-center sm:text-[14px]">
            Você tem alterações não salvas
          </span>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Button variant="ghost" onClick={() => setDays(startingDays(saved))} disabled={saving} className="text-white hover:bg-white/10 hover:text-white">
              Descartar
            </Button>
            <Button variant="inverse" onClick={save} loading={saving}>
              Salvar treinos
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
