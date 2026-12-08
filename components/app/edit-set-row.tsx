"use client";

import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteSetAction, updateSetAction } from "@/app/(app)/actions";
import { HISTORY_URL } from "@/lib/routes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** One logged set, editable in place: load, reps, and removal. */
export function EditSetRow({ setId, position, weight, reps }: { setId: string; position: number; weight: number; reps: number }) {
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
      <span className="w-[72px] text-[13px] text-muted-foreground">{position}ª série</span>
      <label className="flex items-center gap-1.5 text-[13px] text-muted-foreground">
        <Input
          type="text"
          inputMode="numeric"
          aria-label={`Repetições da ${position}ª série`}
          value={r}
          onChange={(e) => setR(e.target.value)}
          className="h-9 w-16 px-3 text-[14px]"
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
          className="h-9 w-20 px-3 text-[14px]"
        />
        kg
      </label>
      {dirty && (
        <Button size="compact" onClick={save} disabled={pending}>
          Salvar
        </Button>
      )}
      <Button variant="ghost" size="compact" onClick={remove} disabled={pending} className="px-3 text-danger hover:bg-danger-bg hover:text-danger">
        Remover
      </Button>
      {error && <span className="w-full text-[13px] text-danger">{error}</span>}
    </div>
  );
}
