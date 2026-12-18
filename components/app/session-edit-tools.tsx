"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { addSetAction, deleteExerciseFromSessionAction, deleteSessionAction } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { ExerciseRef } from "@/lib/data/types";
import { HISTORY_URL } from "@/lib/routes";
import { searchByName } from "@/lib/search";
import { ConfirmDialog } from "./confirm-dialog";
import { ExerciseSearch } from "./exercise-search";
import { PlusIcon, TrashIcon } from "./icons";

const compactInput = "h-9 px-3 text-[14px]";
const REQUEST_FAILED = "Não foi possível concluir. Verifique a conexão e tente de novo.";

/**
 * The set being added and its idempotency key: one UUID per set, resent on every retry until the server answers that it
 * was saved. It lives in the parent of SetForm, so cancelling and reopening the form after a lost answer keeps it.
 */
function useAttempt() {
  const current = useRef<{ exerciseId: string; key: string } | null>(null);
  return {
    keyFor(exerciseId: string) {
      if (current.current?.exerciseId !== exerciseId) current.current = { exerciseId, key: crypto.randomUUID() };
      return current.current.key;
    },
    finish() {
      current.current = null;
    },
  };
}

/** Reps and weight form that appends a set of `exercise` to the session. */
function SetForm({
  sessionId,
  exercise,
  attempt,
  initial,
  submitLabel,
  onDone,
  onCancel,
}: {
  sessionId: string;
  exercise: ExerciseRef;
  attempt: ReturnType<typeof useAttempt>;
  initial?: { weight: number; reps: number };
  submitLabel: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [r, setR] = useState(String(initial?.reps ?? ""));
  const [w, setW] = useState(String(initial?.weight ?? ""));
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
        if (result.code === "set_already_added") attempt.finish();
        return setError(result.error);
      }
      attempt.finish();
      setError(null);
      toast.success("Série adicionada");
      onDone();
    });
  }

  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <label className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
        <Input
          type="text"
          inputMode="numeric"
          aria-label="Repetições"
          value={r}
          onChange={(e) => setR(e.target.value)}
          autoFocus
          className={`${compactInput} w-16`}
        />
        reps
      </label>
      <span className="text-[13px] text-muted-foreground">×</span>
      <label className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
        <Input
          type="text"
          inputMode="decimal"
          aria-label="Carga em kg"
          value={w}
          onChange={(e) => setW(e.target.value)}
          className={`${compactInput} w-20`}
        />
        kg
      </label>
      <Button type="submit" size="compact" disabled={pending}>
        {submitLabel}
      </Button>
      <Button type="button" variant="ghost" size="compact" onClick={onCancel} disabled={pending} className="px-3 text-muted-foreground">
        Cancelar
      </Button>
      {error && <span className="w-full text-[13px] text-danger">{error}</span>}
    </form>
  );
}

/** "Adicionar série" under an exercise, prefilled with its last set. */
export function AddSet({ sessionId, exercise, last }: { sessionId: string; exercise: ExerciseRef; last: { weight: number; reps: number } }) {
  const [open, setOpen] = useState(false);
  const attempt = useAttempt();
  if (!open) {
    return (
      <Button variant="outline" size="compact" onClick={() => setOpen(true)}>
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
      submitLabel="Adicionar"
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
      <div className="rounded-lg border bg-card p-4 shadow-panel">
        <p className="mb-3 text-[15px] font-semibold">{picked.name}</p>
        <SetForm
          sessionId={sessionId}
          exercise={picked}
          attempt={attempt}
          submitLabel="Adicionar exercício"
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

  async function remove() {
    setPending(true);
    try {
      const result = await deleteExerciseFromSessionAction({ sessionId, exerciseId: exercise.id });
      if (!result.ok) {
        toast.error(result.error);
        return false;
      }
      if (result.data.sessionEmpty) router.push(HISTORY_URL);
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
          size="icon-sm"
          aria-label={`Excluir ${exercise.name}`}
          title="Excluir exercício"
          className="text-danger hover:bg-danger-bg hover:text-danger"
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

  async function remove() {
    setPending(true);
    try {
      const result = await deleteSessionAction({ sessionId });
      if (!result.ok) {
        toast.error(result.error);
        return false;
      }
      router.push(HISTORY_URL);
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
        <Button variant="ghost" size="compact" className="text-danger hover:bg-danger-bg hover:text-danger">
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
