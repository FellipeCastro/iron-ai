"use client";

import type { LucideIcon } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SettingsRow, settingsRowClass } from "./settings-list";

type Option = { value: string; label: string; icon?: LucideIcon };

/** A setting with a few fixed options: the row opens a menu and the choice applies at once. */
export function SettingsMenuRow({
  icon,
  label,
  value,
  valueLabel,
  options,
  hint,
  loading,
  disabled,
  onChange,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  /** What the row shows, when it is not the label of the chosen option. */
  valueLabel?: string;
  options: readonly Option[];
  hint?: string;
  loading?: boolean;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger className={settingsRowClass} disabled={disabled}>
        <SettingsRow icon={icon} label={label} value={valueLabel ?? options.find((o) => o.value === value)?.label} loading={loading} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="mr-3 min-w-48">
        {hint && <DropdownMenuLabel className="text-[12px] font-normal text-muted-foreground">{hint}</DropdownMenuLabel>}
        <DropdownMenuRadioGroup value={value} onValueChange={(next) => next !== value && onChange(next)}>
          {options.map(({ value, label, icon: Icon }) => (
            <DropdownMenuRadioItem key={value} value={value}>
              {Icon && <Icon aria-hidden />} {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
