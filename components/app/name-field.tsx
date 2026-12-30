"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { ExerciseRef } from "@/lib/data/types";
import { SuggestionList, useSuggestions } from "./suggestions";

/** Exercise name that wraps onto as many lines as it needs, so it is never cut off. */
export function NameField({
  value,
  onChange,
  suggestions,
  onPick,
}: {
  value: string;
  onChange: (name: string) => void;
  suggestions: ExerciseRef[];
  onPick: (ref: ExerciseRef) => void;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [typing, setTyping] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  const open = typing && value.trim() !== "" && suggestions.length > 0;
  const { inputProps, listProps } = useSuggestions({
    query: value,
    items: suggestions,
    open,
    onPick: (picked) => {
      setTyping(false);
      onPick(picked);
    },
    onClose: () => setTyping(false),
  });

  return (
    <div className="relative" onBlur={() => setTyping(false)}>
      <textarea
        ref={ref}
        rows={1}
        value={value}
        maxLength={80}
        enterKeyHint="done"
        autoComplete="off"
        {...inputProps}
        onChange={(ev) => {
          setTyping(true);
          onChange(ev.target.value.replace(/\s+/g, " "));
        }}
        onKeyDown={(ev) => {
          inputProps.onKeyDown(ev);
          // Without a highlighted suggestion, Enter keeps the typed name and closes the phone keyboard.
          if (ev.key !== "Enter" || ev.defaultPrevented || ev.nativeEvent.isComposing) return;
          ev.preventDefault();
          ev.currentTarget.blur();
        }}
        className="-mx-2 block w-[calc(100%+1rem)] scroll-mt-24 scroll-mb-32 resize-none overflow-hidden rounded-xl border border-transparent bg-transparent px-2 py-0.5 text-[16px] leading-5 font-semibold sm:pointer-fine:text-[14px] outline-none hover:border-border focus:border-ring focus:ring-[3px] focus:ring-ring/15"
      />
      {open && <SuggestionList label="Exercícios parecidos" {...listProps} />}
    </div>
  );
}
