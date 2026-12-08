"use client";

import { toast } from "sonner";
import { useState, useTransition } from "react";
import { updateSessionDurationAction } from "@/app/(app)/actions";
import { MAX_DURATION_MIN } from "@/lib/engine/duration";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/** Inline editor for the duration of a finished workout, in minutes. */
export function EditDuration({ sessionId, minutes }: { sessionId: string; minutes: number }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(String(minutes));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    const parsed = Number(value);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > MAX_DURATION_MIN) return setError(`Use entre 1 e ${MAX_DURATION_MIN} minutos.`);
    startTransition(async () => {
      const result = await updateSessionDurationAction({ sessionId, minutes: parsed });
      if (!result.ok) return setError(result.error);
      setEditing(false);
      setError(null);
      toast.success("Duração atualizada");
    });
  }

  function open() {
    setValue(String(minutes));
    setError(null);
    setEditing(true);
  }

  return (
    <>
      {editing ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
            Duração
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_DURATION_MIN}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              autoFocus
              className="h-9 w-20 px-3 text-[14px]"
            />
            min
          </label>
          <Button type="submit" size="compact" disabled={pending}>
            Salvar
          </Button>
          <Button type="button" variant="ghost" size="compact" onClick={() => setEditing(false)} disabled={pending} className="px-3 text-muted-foreground">
            Cancelar
          </Button>
          {error && <span className="w-full text-[13px] text-danger">{error}</span>}
        </form>
      ) : (
        <Button onClick={open} className="h-10 px-5 text-[14px] shadow-[0_4px_14px_rgba(0,0,0,0.18)]">
          Editar duração
        </Button>
      )}
    </>
  );
}
