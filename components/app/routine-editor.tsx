"use client";

import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useMemo, useState, useTransition } from "react";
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
  withoutRemovals,
} from "@/lib/routine-editor";
import { DAY_LETTERS, MAX_PLANNED_SETS } from "@/lib/routine-rules";
import { ExerciseSearch } from "./exercise-search";
import { IconButton } from "./icon-button";
import { GripIcon, MinusIcon, PlusIcon, TrashIcon } from "./icons";
import { NameField } from "./name-field";
import { SortableRow } from "./sortable-row";
import { useToast } from "./toast";
import { Badge, Card, buttonPrimary, buttonSecondary } from "./ui";

export function RoutineEditor({ initial, catalog }: { initial: Routine; catalog: ExerciseRef[] }) {
  // A new user starts with an empty "A" to fill in.
  const [days, setDays] = useState<RoutineDay[]>(initial.days.length ? initial.days : [{ letter: "A", title: "Treino A", exercises: [] }]);
  const [saved, setSaved] = useState<RoutineDay[]>(initial.days);
  // The routine version this draft was edited from: a save based on an older one is rejected (see saveRoutine).
  const [version, setVersion] = useState(initial.version);
  const [selected, setSelected] = useState<DayLetter>(initial.nextLetter);
  const [query, setQuery] = useState("");
  const [toast, showToast] = useToast();
  const [saving, startTransition] = useTransition();

  const day = days.find((d) => d.letter === selected) ?? days[0];
  const dirty = isDirty(days, saved);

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
      if (!result.ok) return showToast(result.error);
      const next = withoutRemovals(applyRenamed(days, result.data.renamed));
      setDays(next);
      setSaved(next);
      setVersion(result.data.version);
      showToast("Treinos salvos");
    });
  }

  return (
    <>
      {/* Locked while a save is pending: an edit made meanwhile would be overwritten by the saved draft. */}
      <fieldset disabled={saving} className="contents">
      {/* Rotation */}
      <Card className="mt-10">
        <div className="flex flex-col gap-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4">
          <div>
            <h2 className="text-[20px] font-bold">Rodízio</h2>
            <p className="mt-1 text-[14px] text-[#5b5b66]">Os treinos seguem esta ordem, independente do dia da semana.</p>
          </div>
          <div className="flex items-center gap-1.5 pt-2 sm:gap-2" role="tablist" aria-label="Treinos">
            {days.map((d, i) => (
              <div key={d.letter} className="flex items-center gap-1.5 sm:gap-2">
                {i > 0 && <span className="text-[13px] text-[#c4c4cc] sm:text-[16px]">→</span>}
                <button
                  type="button"
                  role="tab"
                  aria-selected={d.letter === day.letter}
                  onClick={() => setSelected(d.letter)}
                  className={`relative flex size-11 shrink-0 items-center justify-center rounded-2xl text-[18px] font-bold transition-colors sm:size-12 sm:text-[20px] ${
                    d.letter === day.letter ? "bg-[#1e1a24] text-white" : "bg-[#f5f5f8] text-[#111] hover:bg-[#ececf1]"
                  }`}
                >
                  {d.letter}
                  {d.letter === initial.nextLetter && (
                    <span className="absolute -top-2 -right-2 rounded-full bg-[#2AABEE] px-1.5 py-0.5 text-[10px] leading-none font-semibold text-white">
                      próximo
                    </span>
                  )}
                </button>
              </div>
            ))}
            {days.length < DAY_LETTERS.length && (
              <button
                type="button"
                onClick={addDay}
                aria-label="Adicionar treino"
                className="ml-1 flex size-11 shrink-0 items-center justify-center rounded-2xl border border-dashed sm:ml-2 sm:size-12 border-[#d4d4d8] text-[#5b5b66] hover:bg-[#f5f5f8]"
              >
                <PlusIcon className="size-5" />
              </button>
            )}
          </div>
        </div>
      </Card>

      {/* Selected day */}
      <Card className="mt-6">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-[#1e1a24] text-[24px] font-bold text-white">
            {day.letter}
          </span>
          <label className="min-w-0 flex-1">
            <span className="sr-only">Nome do treino</span>
            <input
              value={day.title}
              onChange={(e) => updateDay((d) => ({ ...d, title: e.target.value }))}
              className="w-full rounded-[12px] border border-transparent bg-transparent px-2 py-1 text-[24px] font-semibold outline-none hover:border-[#e5e7eb] focus:border-[#111]"
            />
          </label>
          {days.length > 1 && (
            <button type="button" onClick={removeDay} className={`${buttonSecondary} h-10! px-4! text-[#be123c]`}>
              <TrashIcon className="size-4" aria-hidden /> <span className="sr-only sm:not-sr-only">Remover treino</span>
            </button>
          )}
        </div>

        {/* Add exercise */}
        <ExerciseSearch className="mt-6" query={query} onQueryChange={setQuery} results={results} onPick={addExercise} />

        {day.exercises.length === 0 ? (
          <p className="mt-4 rounded-[20px] border border-dashed border-[#e5e7eb] px-6 py-10 text-center text-[15px] text-[#5b5b66]">
            Nenhum exercício ainda. Busque acima para adicionar.
          </p>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={day.exercises.map((e) => e.id)} strategy={verticalListSortingStrategy}>
              <ol className="mt-4 grid gap-3">
                {day.exercises.map((e, i) => (
                  <SortableRow key={e.id} id={e.id}>
                    {(handle) => (
                      <>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                          <div className="flex min-w-0 basis-full items-start gap-2 sm:basis-0 sm:flex-1 sm:items-center sm:gap-4">
                            <button
                              type="button"
                              aria-label={`Arrastar ${e.name} para reordenar`}
                              title="Arraste para reordenar"
                              className="flex size-9 shrink-0 cursor-grab touch-none items-center justify-center rounded-full text-[#8a8a94] hover:bg-[#f3f4f6] active:cursor-grabbing"
                              {...handle}
                            >
                              <GripIcon className="size-5" />
                            </button>
                            <span className="w-4 shrink-0 pt-1.5 text-center text-[15px] font-semibold text-[#8a8a94] sm:pt-0">{i + 1}</span>
                            <div className="min-w-0 flex-1">
                              <label>
                                <span className="sr-only">Nome do exercício</span>
                                <NameField
                                  value={e.name}
                                  onChange={(name) => renameExercise(i, name)}
                                  suggestions={suggestionsFor(e.id, e.name)}
                                  onPick={(ref) => replaceExercise(i, ref)}
                                />
                              </label>
                              <p className="text-[13px] text-[#5b5b66]">{MUSCLE_LABEL[e.muscleGroup]}</p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 rounded-full bg-[#f5f5f8] p-1 max-sm:ml-11" aria-label={`Séries de ${e.name}`}>
                            <button
                              type="button"
                              onClick={() => setSets(i, e.plannedSets - 1)}
                              disabled={e.plannedSets <= 1}
                              aria-label="Menos uma série"
                              className="flex size-8 items-center justify-center rounded-full hover:bg-white disabled:opacity-30"
                            >
                              <MinusIcon className="size-4" />
                            </button>
                            <span className="w-16 text-center text-[14px] font-semibold">
                              {e.plannedSets} {e.plannedSets === 1 ? "série" : "séries"}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSets(i, e.plannedSets + 1)}
                              disabled={e.plannedSets >= MAX_PLANNED_SETS}
                              aria-label="Mais uma série"
                              className="flex size-8 items-center justify-center rounded-full hover:bg-white disabled:opacity-30"
                            >
                              <PlusIcon className="size-4" />
                            </button>
                          </div>

                          <div className="flex items-center gap-1 max-sm:ml-auto">
                            <IconButton
                              label={`Remover ${e.name}`}
                              onClick={() =>
                                updateDay((d) => ({
                                  ...d,
                                  exercises: d.exercises.filter((x) => x.id !== e.id),
                                }))
                              }
                            >
                              <TrashIcon className="size-4 text-[#be123c]" />
                            </IconButton>
                          </div>
                        </div>

                        <div className="mt-3 flex flex-col items-start gap-1 sm:pl-9">
                          {Array.from({ length: e.plannedSets }, (_, s) => {
                            const t = e.targets.find((x) => x.position === s + 1);
                            return (
                              <div key={s} className="flex items-center gap-1">
                                <Badge tone={t ? "neutral" : "blue"}>
                                  {s + 1}ª série · {t ? `${t.reps} reps × ${formatKg(t.weight)}` : "meta a definir"}
                                </Badge>
                                {e.plannedSets > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => deleteSet(i, s)}
                                    aria-label={`Remover a ${s + 1}ª série de ${e.name}`}
                                    title="Remover série"
                                    className="flex size-7 items-center justify-center rounded-full text-[#be123c] hover:bg-[#f3f4f6]"
                                  >
                                    <TrashIcon className="size-3.5" />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </SortableRow>
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        )}

        <p className="mt-6 text-[13px] text-[#8a8a94]">
          As metas de cada série são atualizadas automaticamente: bateu a meta, +1 rep; chegou a 12, a carga sobe e as reps voltam para 6.
        </p>
      </Card>
      </fieldset>

      {/* Save bar */}
      {dirty && (
        <div className="sticky bottom-24 z-20 lg:bottom-6 mt-6 flex flex-wrap items-center justify-between gap-4 rounded-full bg-[#1e1a24] py-3 pr-3 pl-6 text-white shadow-[0_10px_30px_rgba(0,0,0,0.25)]">
          <span className="text-[15px] font-medium">Você tem alterações não salvas</span>
          <div className="flex gap-2">
            <button type="button" onClick={() => setDays(saved)} disabled={saving} className="h-10 rounded-full px-5 text-[15px] font-medium hover:bg-white/10 disabled:opacity-50">
              Descartar
            </button>
            <button type="button" onClick={save} disabled={saving} className={`${buttonPrimary} h-10! bg-white text-[#111]!`}>
              Salvar treinos
            </button>
          </div>
        </div>
      )}
      {toast}
    </>
  );
}
