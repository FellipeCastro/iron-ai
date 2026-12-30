"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { addSetAction, deleteExerciseFromSessionAction, deleteSessionAction } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import type { ExerciseRef } from "@/lib/data/types";
import { HISTORY_URL } from "@/lib/routes";
import { searchByName } from "@/lib/search";
import { ConfirmDialog } from "./confirm-dialog";
import { ExerciseSearch } from "./exercise-search";
import { PlusIcon, TrashIcon } from "./icons";
import { UnitInput } from "./unit-input";

const REQUEST_FAILED = "Não foi possível concluir. Verifique a conexão e tente de novo.";

/**
 * Idempotency keys of the sets being added: one UUID per exercise, resent on every retry until the server answers that
 * the set was saved. They live in the parent of SetForm, so cancelling, reopening the form or adding another exercise
 * after a lost answer keeps the key.
 */
function useAttempt() {
  const keys = useRef<Record<string, string>>({});
  return {
    keyFor(exerciseId: string) {
      return (keys.current[exerciseId] ??= crypto.randomUUID());
    },
    finish(exerciseId: string) {
      delete keys.current[exerciseId];
    },
  };
}

/** Reps and weight form that appends a set of `exercise` to the session. */
function SetForm({
  sessionId,
  exercise,
  attempt,
  initial,
  onDone,
  onCancel,
}: {
  sessionId: string;
  exercise: ExerciseRef;
  attempt: ReturnType<typeof useAttempt>;
  initial?: { weight: number; reps: number };
  onDone: () => void;
  onCancel: () => void;
}) {
  const [r, setR] = useState(String(initial?.reps ?? ""));
  const [w, setW] = useState(String(initial?.weight ?? "").replace(".", ","));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    const idempotencyKey = attempt.keyFor(exercise.id);
    startTransition(async () => {
      let result;
      try {
        result = await addSetAction({ sessionId, exerciseId: exercise.id, weight: Number(w.replace(",", ".") || 0), reps: Number(r), idempotencyKey });
      } catch {
        // The set may have been saved: the key is kept, so trying again cannot add it twice.
        return setError(REQUEST_FAILED);
      }
      if (!result.ok) {
        // The previous try was saved after all: adding from here on is a new set.
        if (result.code === "set_already_added") attempt.finish(exercise.id);
        return setError(result.error);
      }
      attempt.finish(exercise.id);
      setError(null);
      toast.success("Série adicionada");
      onDone();
    });
  }

  return (
    <form
      className="grid grid-cols-2 items-center gap-2 sm:flex sm:flex-wrap"
      onSubmit={(e) => {
        e.preventDefault();
        if (!pending) save();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && !pending) onCancel();
      }}
    >
      <UnitInput
        kind="integer"
        unit="reps"
        aria-label="Repetições"
        placeholder="0"
        value={r}
        onChange={(e) => setR(e.target.value)}
        autoFocus
        wrapperClassName="sm:min-w-26 sm:flex-1"
      />
      <UnitInput kind="decimal" unit="kg" aria-label="Carga em kg" placeholder="0" value={w} onChange={(e) => setW(e.target.value)} wrapperClassName="sm:min-w-26 sm:flex-1" />
      <Button type="submit" loading={pending} className="h-10 px-4">
        Adicionar
      </Button>
      <Button type="button" variant="ghost" onClick={onCancel} disabled={pending} className="h-10 px-4 text-muted-foreground">
        Cancelar
      </Button>
      {error && (
        <p role="alert" className="col-span-full text-[13px] text-danger sm:w-full">
          {error}
        </p>
      )}
    </form>
  );
}

/** "Adicionar série" under an exercise, prefilled with its last set. */
export function AddSet({ sessionId, exercise, last }: { sessionId: string; exercise: ExerciseRef; last: { weight: number; reps: number } }) {
  const [open, setOpen] = useState(false);
  const attempt = useAttempt();
  if (!open) {
    return (
      <Button variant="outline" onClick={() => setOpen(true)} className="h-10 max-sm:w-full">
        <PlusIcon /> Adicionar série
      </Button>
    );
  }
  return (
    <SetForm
      sessionId={sessionId}
      exercise={exercise}
      attempt={attempt}
      initial={last}
      onDone={() => setOpen(false)}
      onCancel={() => setOpen(false)}
    />
  );
}

/** Search box that picks an exercise from the catalog and logs its first set in this session. */
export function AddExercise({ sessionId, catalog }: { sessionId: string; catalog: ExerciseRef[] }) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<ExerciseRef | null>(null);
  const attempt = useAttempt();
  const results = useMemo(() => searchByName(catalog, query), [catalog, query]);

  if (picked) {
    return (
      <div className="rounded-card border border-transparent bg-card p-3.5 shadow-panel sm:p-5 dark:border-border">
        <p className="mb-2 text-[14px] font-semibold">{picked.name}</p>
        <SetForm
          sessionId={sessionId}
          exercise={picked}
          attempt={attempt}
          onDone={() => {
            setPicked(null);
            setQuery("");
          }}
          onCancel={() => setPicked(null)}
        />
      </div>
    );
  }

  return <ExerciseSearch query={query} onQueryChange={setQuery} results={results} onPick={setPicked} />;
}

/** Trash button that removes an exercise, with all its sets, from the session (asks first). */
export function DeleteExercise({ sessionId, exercise }: { sessionId: string; exercise: ExerciseRef }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [leaving, startLeaving] = useTransition();

  async function remove() {
    setPending(true);
    try {
      const result = await deleteExerciseFromSessionAction({ sessionId, exerciseId: exercise.id });
      if (!result.ok) {
        toast.error(result.error);
        return false;
      }
      if (result.data.sessionEmpty) startLeaving(() => router.push(HISTORY_URL));
    } catch {
      toast.error(REQUEST_FAILED);
      return false;
    } finally {
      setPending(false);
    }
  }

  return (
    <ConfirmDialog
      trigger={
        <Button
          variant="ghost"
          size="icon"
          loading={leaving}
          aria-label={`Excluir ${exercise.name}`}
          title="Excluir exercício"
          className="-mr-2 text-danger hover:bg-danger-bg hover:text-danger"
        >
          <TrashIcon className="size-4" />
        </Button>
      }
      title={`Excluir ${exercise.name}?`}
      description="As séries dele neste treino serão apagadas."
      pending={pending}
      onConfirm={remove}
    />
  );
}

/** Delete of the whole workout, confirmed in a dialog. */
export function DeleteSession({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [leaving, startLeaving] = useTransition();

  async function remove() {
    setPending(true);
    try {
      const result = await deleteSessionAction({ sessionId });
      if (!result.ok) {
        toast.error(result.error);
        return false;
      }
      startLeaving(() => router.push(HISTORY_URL));
    } catch {
      toast.error(REQUEST_FAILED);
      return false;
    } finally {
      setPending(false);
    }
  }

  return (
    <ConfirmDialog
      trigger={
        <Button variant="ghost" loading={leaving} className="text-danger hover:bg-danger-bg hover:text-danger">
          <TrashIcon /> Excluir treino
        </Button>
      }
      title="Excluir este treino?"
      description="Não dá para desfazer."
      confirmLabel="Excluir treino"
      pending={pending}
      onConfirm={remove}
    />
  );
}
