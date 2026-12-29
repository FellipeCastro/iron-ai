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
            dark
            kind="integer"
            unit="min"
            aria-label="Duração em minutos"
            aria-invalid={error ? true : undefined}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
            wrapperClassName="w-28"
          />
          <Button type="submit" variant="inverse" loading={pending} className="px-4">
            Salvar
          </Button>
          <Button type="button" variant="ghost" onClick={() => setEditing(false)} disabled={pending} className="px-3 text-white/70 hover:bg-white/10 hover:text-white">
            Cancelar
          </Button>
          {error && <span role="alert" className="w-full rounded-md border border-danger/40 bg-danger/30 px-2.5 py-1 text-[13px] text-white">{error}</span>}
        </form>
      ) : (
        <Button variant="inverse" onClick={open} className="px-5">
          Editar duração
        </Button>
      )}
    </>
  );
}
