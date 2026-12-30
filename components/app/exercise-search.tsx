"use client";

import type { ExerciseRef } from "@/lib/data/types";
import { cn } from "@/lib/utils";
import { SearchInput } from "./search-input";
import { SuggestionList, useSuggestions } from "./suggestions";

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
}: {
  query: string;
  onQueryChange: (query: string) => void;
  results: ExerciseRef[];
  onPick: (ref: ExerciseRef) => void;
  className?: string;
}) {
  const open = query.trim() !== "";
  const { inputProps, listProps } = useSuggestions({ query, items: results, open, preselect: true, onPick, onClose: () => onQueryChange("") });

  return (
    <div className={cn("relative z-20", className)}>
      <SearchInput
        value={query}
        onValueChange={onQueryChange}
        label="Adicionar exercício"
        placeholder="Adicionar exercício"
        enterKeyHint="done"
        {...inputProps}
      />
      {open && results.length > 0 && <SuggestionList label="Exercícios encontrados" {...listProps} />}
      {open && results.length === 0 && (
        <p role="status" className="absolute inset-x-0 top-full z-30 mt-2 rounded-2xl border bg-popover px-4 py-3.5 text-[14px] text-muted-foreground shadow-popover">
          Nenhum exercício encontrado para “{query.trim()}”.
        </p>
      )}
    </div>
  );
}
