"use client";

import { X } from "lucide-react";
import { useRef } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { SearchIcon } from "./icons";

/** Search field with the magnifier and a clear button, the same on iOS, Android and desktop. */
export function SearchInput({
  value,
  onValueChange,
  label,
  className,
  ...props
}: Omit<React.ComponentProps<typeof Input>, "value" | "onChange" | "type"> & {
  value: string;
  onValueChange: (value: string) => void;
  label: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <div className="relative">
      <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-subtle" />
      <Input
        ref={ref}
        type="text"
        inputMode="search"
        enterKeyHint="search"
        aria-label={label}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        className={cn("pl-11", value !== "" && "pr-11", className)}
        {...props}
      />
      {value !== "" && (
        <button
          type="button"
          aria-label="Limpar busca"
          // Keep the focus (and the phone keyboard) on the field.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onValueChange("");
            ref.current?.focus();
          }}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-md text-subtle outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          <X className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}
