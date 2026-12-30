"use client";

import { Trophy } from "lucide-react";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { saveSessionAction } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import Link from "@/components/ui/link";
import type { ExerciseRef, SessionExercise } from "@/lib/data/types";
import { MAX_SET_REPS, MAX_SET_WEIGHT_KG } from "@/lib/engine/session-edit";
import { MUSCLE_LABEL } from "@/lib/format";
import { searchExcluding } from "@/lib/routine-editor";
import { exerciseUrl } from "@/lib/routes";
import {
  draftPositions,
  draftSets,
  draftSync,
  isDraftDirty,
  isValidDraft,
  isValidReps,
  isValidWeight,
  newDraftExercise,
  resizeDraftSets,
  startingDraft,
  type DraftExercise,
  type DraftSet,
} from "@/lib/session-editor";
import { cn } from "@/lib/utils";
import { AddSetButton } from "./add-set-button";
import { ExerciseSearch } from "./exercise-search";
import { TrashIcon } from "./icons";
import { SaveBar } from "./save-bar";
import { Badge, panelClass } from "./ui";
import { UnitInput } from "./unit-input";

type Props = { sessionId: string; exercises: SessionExercise[]; catalog: ExerciseRef[] };

/**
 * The sets of a finished workout, edited like the routine: nothing is saved until "Salvar treino". A save gives new ids
 * to the sets it corrects, and the draft then starts again from the saved workout. If the sets change elsewhere while
 * there are unsaved changes, the draft stays and the save bar shows the conflict.
 */
export function SessionEditor({ sessionId, exercises, catalog }: Props) {
  const latest = useMemo(() => startingDraft(exercises), [exercises]);
  // What this draft was edited from.
  const [start, setStart] = useState(latest);
  const [draft, setDraft] = useState(start);
  const [query, setQuery] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  // First set of the exercise just added: its field takes the focus and is scrolled to.
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  // The draft was saved, and the page has not brought the saved workout yet.
  const [saved, setSaved] = useState(false);

  const sync = draftSync({ draft, start, latest, saved });
  // During the render, so the old draft is never shown over the new workout.
  if (sync === "restart") restart();
  // While saving, the new sets are most likely this save's own.
  const conflict = sync === "conflict" && !saving;

  const results = useMemo(() => searchExcluding(catalog, new Set(draft.map((e) => e.id)), query), [catalog, draft, query]);
  const dirty = isDraftDirty(draft, start);
  const empty = draft.length === 0;

  const updateExercise = (id: string, fn: (e: DraftExercise) => DraftExercise) => setDraft((all) => all.map((e) => (e.id === id ? fn(e) : e)));

  const updateSet = (id: string, key: string, change: Partial<Pick<DraftSet, "reps" | "weight">>) =>
    updateExercise(id, (e) => ({ ...e, sets: e.sets.map((s) => (s.key === key ? { ...s, ...change } : s)) }));

  function addExercise(ref: ExerciseRef) {
    const key = crypto.randomUUID();
    setDraft((all) => [...all, newDraftExercise(ref, key)]);
    setFocusKey(key);
    setQuery("");
  }

  /** Drops the draft and starts again from the workout as the page last brought it. */
  function restart() {
    setStart(latest);
    setDraft(latest);
    setShowErrors(false);
    setFocusKey(null);
    setSaved(false);
  }

  function save() {
    if (!isValidDraft(draft)) {
      setShowErrors(true);
      toast.error(`Confira as séries: de 1 a ${MAX_SET_REPS} repetições e carga até ${MAX_SET_WEIGHT_KG} kg.`);
      return;
    }
    startSaving(async () => {
      try {
        const result = await saveSessionAction({ sessionId, baseSetIds: start.flatMap((e) => e.sets.map((s) => s.key)), ...draftSets(draft) });
        if (result.ok) {
          setSaved(true);
          toast.success("Treino salvo");
        } else toast.error(result.error);
      } catch {
        // It may have been saved: the draft keeps its request ids, so trying again cannot add a set twice.
        toast.error("Não foi possível concluir. Verifique a conexão e tente de novo.");
      }
    });
  }

  return (
    <>
      <fieldset disabled={saving} className="contents">
        <ExerciseSearch className="mt-3 sm:mt-4" query={query} onQueryChange={setQuery} results={results} onPick={addExercise} />
      </fieldset>

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          // Closes the phone keyboard, so the result is visible.
          if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
          if (dirty && !empty && !conflict && !saving) save();
        }}
      >
        {/* Locked while a save is pending: an edit made meanwhile would be lost. */}
        <fieldset disabled={saving} className="contents">
          <ol className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3 sm:mt-4 sm:gap-4">
            {draft.map((e) => {
              const positions = draftPositions(e.sets);
              return (
                <li key={e.id} className={cn(panelClass, "p-3 sm:p-4")}>
                  <div className="flex items-center">
                    <div className="min-w-0 flex-1 pl-1">
                      <Link href={exerciseUrl(e.id)} className="inline-flex items-center gap-2 text-[15px] leading-5 font-bold hover:underline sm:text-[16px]">
                        {e.name}
                        {e.isExtra && <Badge>extra</Badge>}
                      </Link>
                      <p className="text-[12px] leading-4 text-muted-foreground">
                        {MUSCLE_LABEL[e.muscleGroup]} ·{" "}
                        <span className="tabular-nums" aria-live="polite">
                          {e.sets.length} {e.sets.length === 1 ? "série" : "séries"}
                        </span>
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remover ${e.name}`}
                      title={`Remover ${e.name}`}
                      onClick={() => setDraft((all) => all.filter((x) => x.id !== e.id))}
                      className="-mr-1.5 text-subtle hover:bg-danger-bg hover:text-danger"
                    >
                      <TrashIcon className="size-4" />
                    </Button>
                  </div>

                  <ul className="mt-2 grid gap-2">
                    {e.sets.map((s, i) => (
                      <SetRow
                        key={s.key}
                        set={s}
                        position={positions[i]}
                        exerciseName={e.name}
                        showErrors={showErrors}
                        autoFocus={s.key === focusKey}
                        onChange={(change) => updateSet(e.id, s.key, change)}
                        onRemove={e.sets.length > 1 ? () => updateExercise(e.id, (x) => ({ ...x, sets: x.sets.filter((y) => y.key !== s.key) })) : undefined}
                      />
                    ))}
                  </ul>
                  <AddSetButton exerciseName={e.name} onClick={() => updateExercise(e.id, (x) => resizeDraftSets(x, x.sets.length + 1, () => crypto.randomUUID()))} />
                </li>
              );
            })}
          </ol>
        </fieldset>

        {dirty && (
          <SaveBar
            message={
              conflict
                ? "Este treino mudou em outro lugar. Descarte para ver a versão atual"
                : empty
                  ? "Adicione um exercício ou exclua o treino abaixo"
                  : "Você tem alterações não salvas"
            }
            saveLabel="Salvar treino"
            saving={saving}
            canSave={!empty && !conflict}
            onDiscard={restart}
          />
        )}
      </form>
    </>
  );
}

/** Reps and load of one set. */
function SetRow({
  set,
  position,
  exerciseName,
  showErrors,
  autoFocus,
  onChange,
  onRemove,
}: {
  set: DraftSet;
  position: number;
  exerciseName: string;
  showErrors: boolean;
  autoFocus: boolean;
  onChange: (change: Partial<Pick<DraftSet, "reps" | "weight">>) => void;
  /** Absent on the only set of an exercise: the exercise is removed instead. */
  onRemove?: () => void;
}) {
  const row = useRef<HTMLLIElement>(null);
  // Focusing alone can leave the field behind the save bar.
  useEffect(() => {
    if (autoFocus) row.current?.scrollIntoView({ block: "center" });
  }, [autoFocus]);

  return (
    <li ref={row} className="grid grid-cols-[2.25rem_minmax(0,1fr)_minmax(0,1fr)_2.5rem] items-center gap-2 pl-1 sm:grid-cols-[4.75rem_minmax(0,1fr)_minmax(0,1fr)_2.5rem]">
      <span className="inline-flex items-center gap-1 text-[13px] font-medium text-muted-foreground">
        {position}ª<span className="max-sm:sr-only"> série</span>
        {set.saved?.isPr && <Trophy className="size-3.5 shrink-0 text-record-foreground" aria-label="recorde" />}
      </span>
      <UnitInput
        kind="integer"
        unit="reps"
        aria-label={`Repetições da ${position}ª série de ${exerciseName}`}
        aria-invalid={(showErrors && !isValidReps(set.reps)) || undefined}
        placeholder="0"
        value={set.reps}
        onChange={(e) => onChange({ reps: e.target.value })}
        autoFocus={autoFocus}
      />
      <UnitInput
        kind="decimal"
        unit="kg"
        aria-label={`Carga da ${position}ª série de ${exerciseName} em kg`}
        aria-invalid={(showErrors && !isValidWeight(set.weight)) || undefined}
        placeholder="0"
        value={set.weight}
        onChange={(e) => onChange({ weight: e.target.value })}
      />
      {onRemove && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onRemove}
          aria-label={`Remover a ${position}ª série de ${exerciseName}`}
          title="Remover série"
          className="text-subtle hover:bg-danger-bg hover:text-danger"
        >
          <TrashIcon className="size-3.5" />
        </Button>
      )}
    </li>
  );
}
