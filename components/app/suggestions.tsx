"use client";

import { useId, useState } from "react";
import type { ExerciseRef } from "@/lib/data/types";
import { MUSCLE_LABEL } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * Keyboard control of a suggestion list, following the ARIA combobox pattern: the focus stays in the text field, the
 * arrows move the highlight, Enter picks it and Escape closes the list.
 */
export function useSuggestions({
  query,
  items,
  open,
  preselect = false,
  onPick,
  onClose,
}: {
  /** The typed text: when it changes, the highlight goes back to the start. */
  query: string;
  items: ExerciseRef[];
  open: boolean;
  /** Highlight the first item, so Enter picks it. Leave off where Enter should keep the typed text. */
  preselect?: boolean;
  onPick: (ref: ExerciseRef) => void;
  onClose: () => void;
}) {
  const listId = useId();
  const [highlight, setHighlight] = useState({ query, index: preselect ? 0 : -1 });
  const index = highlight.query === query ? highlight.index : preselect ? 0 : -1;
  const active = open && index < items.length ? index : -1;
  const optionId = (i: number) => `${listId}-${i}`;

  function move(to: number) {
    const next = (to + items.length) % items.length;
    setHighlight({ query, index: next });
    document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
  }

  function onKeyDown(e: React.KeyboardEvent) {
    // Enter also confirms the word of an input method (IME): that one is not a pick.
    if (!open || e.nativeEvent.isComposing) return;
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (items.length === 0) {
      return;
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      move(active + 1);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      move(active < 0 ? items.length - 1 : active - 1);
    } else if (e.key === "Enter" && active >= 0) {
      e.preventDefault();
      onPick(items[active]);
    }
  }

  return {
    inputProps: {
      role: "combobox",
      "aria-autocomplete": "list",
      "aria-expanded": open,
      "aria-controls": open ? listId : undefined,
      "aria-activedescendant": active >= 0 ? optionId(active) : undefined,
      onKeyDown,
    } as const,
    listProps: { id: listId, items, active, optionId, onPick },
  };
}

/** The dropdown of useSuggestions. Its height is capped so it fits above a phone keyboard, and it scrolls. */
export function SuggestionList({
  id,
  items,
  active,
  optionId,
  onPick,
  label,
}: ReturnType<typeof useSuggestions>["listProps"] & { label: string }) {
  return (
    <ul
      id={id}
      role="listbox"
      aria-label={label}
      className="absolute inset-x-0 top-full z-30 mt-2 max-h-[min(18rem,40dvh)] overflow-y-auto overscroll-contain rounded-2xl border bg-popover p-1.5 shadow-popover"
    >
      {items.map((r, i) => (
        <li
          key={r.id}
          id={optionId(i)}
          role="option"
          aria-selected={i === active}
          // Keep the focus (and the phone keyboard) on the field; the pick itself happens on click.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(r)}
          className={cn(
            "flex min-h-11 items-center justify-between gap-4 rounded-xl px-3 py-2 text-left hover:bg-accent active:bg-accent",
            i === active && "bg-accent",
          )}
        >
          <span className="text-[14px] font-medium">{r.name}</span>
          <span className="shrink-0 text-[12px] text-muted-foreground">{MUSCLE_LABEL[r.muscleGroup]}</span>
        </li>
      ))}
    </ul>
  );
}
