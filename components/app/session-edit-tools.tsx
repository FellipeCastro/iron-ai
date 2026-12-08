"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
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

/** Reps and weight form that appends a set of `exercise` to the session. */
function SetForm({
  sessionId,
  exercise,
  initial,
  submitLabel,
  onDone,
  onCancel,
}: {
  sessionId: string;
  exercise: ExerciseRef;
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
    startTransition(async () => {
      const result = await addSetAction({ sessionId, exerciseId: exercise.id, weight: Number(w.replace(",", ".") || 0), reps: Number(r) });
      if (!result.ok) return setError(result.error);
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
  if (!open) {
    return (
      <Button variant="outline" size="compact" onClick={() => setOpen(true)}>
        <PlusIcon /> Adicionar série
      </Button>
    );
  }
  return <SetForm sessionId={sessionId} exercise={exercise} initial={last} submitLabel="Adicionar" onDone={() => setOpen(false)} onCancel={() => setOpen(false)} />;
}

/** Search box that picks an exercise from the catalog and logs its first set in this session. */
export function AddExercise({ sessionId, catalog }: { sessionId: string; catalog: ExerciseRef[] }) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<ExerciseRef | null>(null);
  const results = useMemo(() => searchByName(catalog, query), [catalog, query]);

  if (picked) {
    return (
      <div className="rounded-[20px] border border-divider bg-card p-4">
        <p className="mb-3 text-[15px] font-semibold">{picked.name}</p>
        <SetForm
          sessionId={sessionId}
          exercise={picked}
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
      description="O exercício e todas as suas séries neste treino serão apagados."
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
      description="O treino e todas as suas séries serão apagados. Não dá para desfazer."
      confirmLabel="Excluir treino"
      pending={pending}
      onConfirm={remove}
    />
  );
}
