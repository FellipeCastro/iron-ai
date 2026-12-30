"use client";

import { toast } from "sonner";
import { useState, useTransition } from "react";
import { updateSessionDurationAction } from "@/app/(app)/actions";
import { MAX_DURATION_MIN } from "@/lib/engine/duration";
import { Button } from "@/components/ui/button";
import { UnitInput } from "./unit-input";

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
            if (!pending) save();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && !pending) setEditing(false);
          }}
        >
          <UnitInput
            kind="integer"
            unit="min"
            aria-label="Duração em minutos"
            aria-invalid={error ? true : undefined}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
            wrapperClassName="w-26"
          />
          <Button type="submit" loading={pending} className="h-10 px-4">
            Salvar
          </Button>
          <Button type="button" variant="ghost" onClick={() => setEditing(false)} disabled={pending} className="h-10 px-3 text-muted-foreground">
            Cancelar
          </Button>
          {error && <span role="alert" className="w-full rounded-xl px-1 text-[13px] text-danger">{error}</span>}
        </form>
      ) : (
        <Button variant="outline" size="sm" onClick={open}>
          Editar duração
        </Button>
      )}
    </>
  );
}
