"use client";

import type { ExerciseRef } from "@/lib/data/types";
import { MUSCLE_LABEL } from "@/lib/format";
import { SearchIcon } from "./icons";
import { Input } from "@/components/ui/input";

/**
 * Catalog search box with its results dropdown (shown while something is typed). Controlled: the parent keeps the
 * query and computes `results`, so each screen decides what to leave out of the catalog.
 */
export function ExerciseSearch({
  query,
  onQueryChange,
  results,
  onPick,
  className,
  dark = false,
}: {
  query: string;
  onQueryChange: (query: string) => void;
  results: ExerciseRef[];
  onPick: (ref: ExerciseRef) => void;
  className?: string;
  /** On a surface-dark card (routine editor). */
  dark?: boolean;
}) {
  return (
    <div className={className ? `relative z-30 ${className}` : "relative z-30"}>
      <label className="relative block">
        <span className="sr-only">Adicionar exercício</span>
        <SearchIcon className={`pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 ${dark ? "text-white/50" : "text-subtle"}`} />
        <Input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Adicionar exercício (ex.: supino)"
          className={dark ? "border-white/10 bg-white/5 pl-11 text-white placeholder:text-white/50 focus-visible:border-white/40" : "pl-11"}
        />
      </label>
      {query.trim() && (
        <ul className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-lg border bg-popover shadow-popover">
          {results.map((r) => (
            <li key={r.id}>
              <button
                type="button"
                onClick={() => onPick(r)}
                className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left hover:bg-soft"
              >
                <span className="text-[15px] font-medium">{r.name}</span>
                <span className="text-[13px] text-muted-foreground">{MUSCLE_LABEL[r.muscleGroup]}</span>
              </button>
            </li>
          ))}
          {results.length === 0 && <li className="px-5 py-4 text-[14px] text-muted-foreground">Nenhum exercício encontrado.</li>}
        </ul>
      )}
    </div>
  );
}
