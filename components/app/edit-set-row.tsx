"use client";

import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { deleteSetAction, updateSetAction } from "@/app/(app)/actions";
import { HISTORY_URL } from "@/lib/routes";
import { Button } from "@/components/ui/button";
import { Trophy } from "lucide-react";
import { TrashIcon } from "./icons";
import { UnitInput } from "./unit-input";

/** One logged set, editable in place: load, reps, and removal. Enter saves and Escape undoes the edit. */
export function EditSetRow({ setId, position, weight, reps, isPr = false }: { setId: string; position: number; weight: number; reps: number; isPr?: boolean }) {
  const router = useRouter();
  const errorId = useId();
  const [w, setW] = useState(String(weight).replace(".", ","));
  const [r, setR] = useState(String(reps));
  const [error, setError] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();
  const [removing, startRemoving] = useTransition();
  const pending = saving || removing;

  const dirty = Number(w.replace(",", ".")) !== weight || Number(r) !== reps;

  function save() {
    const nextWeight = Number(w.replace(",", "."));
    const nextReps = Number(r);
    startSaving(async () => {
      const result = await updateSetAction({ setId, weight: nextWeight, reps: nextReps });
      if (!result.ok) return setError(result.error);
      setError(null);
      toast.success("Série atualizada");
    });
  }

  function undo() {
    setW(String(weight).replace(".", ","));
    setR(String(reps));
    setError(null);
  }

  function remove() {
    startRemoving(async () => {
      const result = await deleteSetAction({ setId });
      if (!result.ok) return setError(result.error);
      if (result.data.sessionEmpty) startRemoving(() => router.push(HISTORY_URL));
      else toast.success("Série removida");
    });
  }

  const invalid = { "aria-invalid": error ? true : undefined, "aria-describedby": error ? errorId : undefined };

  return (
    // Phones: the fields share the row and "Salvar" gets its own line. From sm up everything is on one line.
    <form
      className="grid grid-cols-[2.25rem_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 sm:flex sm:flex-wrap"
      onSubmit={(e) => {
        e.preventDefault();
        // Closes the phone keyboard, so the result is visible.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        if (dirty && !pending) save();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape" && dirty && !pending) undo();
      }}
    >
      <span className="inline-flex items-center gap-1 text-[13px] font-medium text-muted-foreground sm:w-[76px]">
        {position}ª<span className="max-sm:sr-only"> série</span>
        {isPr && <Trophy className="size-3.5 shrink-0 text-record-foreground" aria-label="recorde" />}
      </span>
      <UnitInput
        kind="integer"
        unit="reps"
        aria-label={`Repetições da ${position}ª série`}
        value={r}
        onChange={(e) => setR(e.target.value)}
        wrapperClassName="sm:min-w-26 sm:flex-1"
        {...invalid}
      />
      <UnitInput
        kind="decimal"
        unit="kg"
        aria-label={`Carga da ${position}ª série em kg`}
        value={w}
        onChange={(e) => setW(e.target.value)}
        wrapperClassName="sm:min-w-26 sm:flex-1"
        {...invalid}
      />
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={remove}
        disabled={pending}
        loading={removing}
        aria-label={`Remover ${position}ª série`}
        title="Remover série"
        className="text-subtle hover:bg-danger-bg hover:text-danger sm:order-last"
      >
        <TrashIcon className="size-4" aria-hidden />
      </Button>
      {dirty && (
        <Button type="submit" disabled={pending} loading={saving} className="col-span-full h-10 sm:px-4">
          Salvar
        </Button>
      )}
      {error && (
        <p id={errorId} role="alert" className="col-span-full text-[13px] text-danger sm:order-last sm:w-full">
          {error}
        </p>
      )}
    </form>
  );
}
