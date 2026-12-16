"use client";

import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteSetAction, updateSetAction } from "@/app/(app)/actions";
import { HISTORY_URL } from "@/lib/routes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Trophy } from "lucide-react";
import { TrashIcon } from "./icons";

/** One logged set, editable in place: load, reps, and removal. */
export function EditSetRow({ setId, position, weight, reps, isPr = false }: { setId: string; position: number; weight: number; reps: number; isPr?: boolean }) {
  const router = useRouter();
  const [w, setW] = useState(String(weight));
  const [r, setR] = useState(String(reps));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const dirty = Number(w.replace(",", ".")) !== weight || Number(r) !== reps;

  function save() {
    const nextWeight = Number(w.replace(",", "."));
    const nextReps = Number(r);
    startTransition(async () => {
      const result = await updateSetAction({ setId, weight: nextWeight, reps: nextReps });
      if (!result.ok) return setError(result.error);
      setError(null);
      toast.success("Série atualizada");
    });
  }

  function remove() {
    startTransition(async () => {
      const result = await deleteSetAction({ setId });
      if (!result.ok) return setError(result.error);
      if (result.data.sessionEmpty) router.push(HISTORY_URL);
      else toast.success("Série removida");
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="inline-flex w-12 items-center gap-1 text-[13px] text-muted-foreground sm:w-[92px]">
        {position}ª<span className="max-sm:sr-only"> série</span>
        {isPr && <Trophy className="size-3.5 text-record-foreground" aria-label="recorde" />}
      </span>
      <label className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
        <Input
          type="text"
          inputMode="numeric"
          aria-label={`Repetições da ${position}ª série`}
          value={r}
          onChange={(e) => setR(e.target.value)}
          className="h-9 w-14 px-3 text-[14px] sm:w-16"
        />
        reps
      </label>
      <span className="text-[13px] text-muted-foreground">×</span>
      <label className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
        <Input
          type="text"
          inputMode="decimal"
          aria-label={`Carga da ${position}ª série em kg`}
          value={w}
          onChange={(e) => setW(e.target.value)}
          className="h-9 w-16 px-3 text-[14px] sm:w-20"
        />
        kg
      </label>
      {dirty && (
        <Button size="compact" onClick={save} disabled={pending}>
          Salvar
        </Button>
      )}
      <Button
        variant="ghost"
        size="compact"
        onClick={remove}
        disabled={pending}
        aria-label={`Remover ${position}ª série`}
        className="px-2 text-danger hover:bg-danger-bg hover:text-danger sm:px-3"
      >
        <TrashIcon className="size-4 sm:hidden" aria-hidden />
        <span className="max-sm:hidden">Remover</span>
      </Button>
      {error && <span className="w-full text-[13px] text-danger">{error}</span>}
    </div>
  );
}
