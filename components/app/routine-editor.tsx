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
import { ListPlus } from "lucide-react";
import { GripIcon, MinusIcon, PlusIcon, TrashIcon } from "./icons";
import { NameField } from "./name-field";
import { SortableRow } from "./sortable-row";
import { EmptyState } from "./ui";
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
      {/* Rotation: the workouts in order, in the look of the dashboard's week strip. */}
      <TabsList aria-label="Treinos" className="mt-4 w-full justify-start gap-4 bg-transparent p-0 group-data-[orientation=horizontal]/tabs:h-auto sm:mt-6">
        {days.map((d) => (
          <div key={d.letter} className="flex flex-col items-center gap-1">
            <TabsTrigger
              value={d.letter}
              className="size-10 flex-none shrink-0 rounded-full border border-transparent bg-card px-0 text-[15px] font-bold text-foreground shadow-panel hover:bg-accent data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground dark:border-border dark:text-foreground dark:data-[state=active]:border-primary dark:data-[state=active]:bg-primary dark:data-[state=active]:text-primary-foreground"
            >
              {d.letter}
            </TabsTrigger>
            <span className="h-4 text-[11px] leading-4 font-medium text-muted-foreground">{d.letter === initial.nextLetter && "próximo"}</span>
          </div>
        ))}
        {days.length < DAY_LETTERS.length && (
          <Button variant="outline" size="icon" onClick={addDay} aria-label="Adicionar treino" title="Adicionar treino" className="mb-5 border-dashed border-line bg-transparent text-muted-foreground">
            <PlusIcon className="size-4" />
          </Button>
        )}
      </TabsList>

      {/* Selected day: one panel per tab; Radix renders only the active one. */}
      {days.map((tab) => (
      <TabsContent key={tab.letter} value={tab.letter}>
      {tab.letter === day.letter && (
      <>
        <div className="mt-2 flex items-center gap-2">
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
              className="-ml-2 w-full rounded-xl border border-transparent bg-transparent px-2 py-1.5 text-[17px] leading-6 font-bold outline-none placeholder:text-faint hover:border-border focus:border-ring focus:ring-[3px] focus:ring-ring/15 sm:text-[20px]"
            />
          </label>
          {days.length > 1 && (
            <Button variant="ghost" onClick={removeDay} title="Remover treino" className="h-10 shrink-0 text-muted-foreground hover:bg-danger-bg hover:text-danger max-sm:-mr-2 max-sm:w-10 max-sm:px-0 sm:px-4">
              <TrashIcon className="size-4" aria-hidden /> <span className="sr-only sm:not-sr-only">Remover treino</span>
            </Button>
          )}
        </div>

        {/* Add exercise */}
        <ExerciseSearch className="mt-2" query={query} onQueryChange={setQuery} results={results} onPick={addExercise} />

        {day.exercises.length === 0 ? (
          <EmptyState
            className="mt-3"
            icon={ListPlus}
            title="Monte este treino"
            description="Busque um exercício no campo acima e toque nele para adicionar. Depois é só ajustar as séries."
          />
        ) : (
          <DndContext id={dndId} sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={day.exercises.map((e) => e.id)} strategy={verticalListSortingStrategy}>
              <ol className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3 sm:gap-4">
                {day.exercises.map((e, i) => (
                  <SortableRow key={e.id} id={e.id}>
                    {(handle) => (
                      <>
                        <div className="flex flex-wrap items-center justify-end">
                          <div className="flex min-w-0 flex-1 items-center gap-1 max-[22.4rem]:basis-full">
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Arrastar ${e.name} para reordenar`}
                              title="Arraste para reordenar"
                              className="-ml-1.5 w-8 cursor-grab touch-none text-faint hover:text-muted-foreground active:cursor-grabbing"
                              {...handle}
                            >
                              <GripIcon className="size-4" />
                            </Button>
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
                              <p className="text-[12px] leading-4 text-muted-foreground">
                                {MUSCLE_LABEL[e.muscleGroup]} ·{" "}
                                <span className="tabular-nums" aria-live="polite">
                                  {e.plannedSets} {e.plannedSets === 1 ? "série" : "séries"}
                                </span>
                              </p>
                            </div>
                          </div>

                          {/* Round 28px buttons inside 40px targets. */}
                          <div role="group" className="ml-2 flex items-center" aria-label={`Séries de ${e.name}`}>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setSets(i, e.plannedSets - 1)}
                              disabled={e.plannedSets <= 1}
                              aria-label="Menos uma série"
                              title="Menos uma série"
                              className="group/step w-9 hover:bg-transparent disabled:opacity-30"
                            >
                              <span className="flex size-7 items-center justify-center rounded-full border border-foreground transition-colors group-hover/step:bg-accent">
                                <MinusIcon className="size-3.5" />
                              </span>
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => setSets(i, e.plannedSets + 1)}
                              disabled={e.plannedSets >= MAX_PLANNED_SETS}
                              aria-label="Mais uma série"
                              title="Mais uma série"
                              className="group/step w-9 hover:bg-transparent disabled:opacity-30"
                            >
                              <span className="flex size-7 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity group-hover/step:opacity-85">
                                <PlusIcon className="size-3.5" />
                              </span>
                            </Button>
                          </div>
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
                            className="-mr-1.5 text-subtle hover:bg-danger-bg hover:text-danger"
                          >
                            <TrashIcon className="size-4" />
                          </Button>
                        </div>

                        <ul className="mt-2 grid divide-y divide-divider rounded-xl bg-muted/60">
                          {Array.from({ length: e.plannedSets }, (_, s) => {
                            const t = e.targets.find((x) => x.position === s + 1);
                            return (
                              <li key={s} className="flex h-10 items-center gap-3 pl-3">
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
                                    className="-ml-2 text-subtle hover:bg-danger-bg hover:text-danger"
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

        <p className="mt-4 px-1 text-[12px] leading-[18px] text-muted-foreground">
          As metas de cada série são atualizadas automaticamente: bateu a meta, +1 rep; chegou a 12, a carga sobe e as reps voltam para 6.
        </p>
      </>
      )}
      </TabsContent>
      ))}
      </Tabs>
      </fieldset>

      {/* Save bar */}
      {dirty && (
        <div className="sticky bottom-[calc(var(--bottom-nav-height)+0.75rem)] z-20 mt-4 flex flex-col gap-2 rounded-card border border-white/10 bg-surface-dark p-3 text-white sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:pl-6 lg:bottom-6 shadow-[0_10px_30px_rgba(0,0,0,0.25)]">
          <span role="status" className="text-[13px] font-medium max-sm:text-center">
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
