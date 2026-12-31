"use client";

import { CalendarDays, Clock, Globe, Weight } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { saveSettingsAction } from "@/app/(app)/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Settings } from "@/lib/data/types";
import { WEEKDAYS, plural } from "@/lib/format";
import { SettingsGroup, SettingsRow, settingsRowClass } from "./settings-list";
import { SettingsMenuRow } from "./settings-menu-row";

const TIMEZONES = [
  { value: "America/Sao_Paulo", label: "Brasília (GMT−3)" },
  { value: "America/Manaus", label: "Manaus (GMT−4)" },
  { value: "America/Rio_Branco", label: "Rio Branco (GMT−5)" },
  { value: "America/Noronha", label: "Fernando de Noronha (GMT−2)" },
  { value: "Europe/Lisbon", label: "Lisboa" },
];

const kgLabel = (kg: number) => `+${String(kg).replace(".", ",")} kg`;
const INCREMENTS = [1, 2, 2.5, 5].map((kg) => ({ value: String(kg), label: kgLabel(kg) }));

type Prefs = Pick<Settings, "timezone" | "reminderTime" | "trainingDays" | "weightIncrementKg">;

/** Up to 3 days fit in the row by name; more than that becomes a count. */
function daysLabel(days: number[]) {
  if (days.length === 0) return "Nenhum";
  if (days.length > 3) return `${days.length} dias`;
  return WEEKDAYS.filter((d) => days.includes(d.iso)).map((d) => d.short).join(", ");
}

/** Each row saves its own setting; the action takes them all, so the others go along as they were last saved. */
export function TrainingSettings({ initial }: { initial: Prefs }) {
  const [prefs, setPrefs] = useState<Prefs>({
    timezone: initial.timezone,
    reminderTime: initial.reminderTime,
    trainingDays: initial.trainingDays,
    weightIncrementKg: initial.weightIncrementKg,
  });
  const [saving, setSaving] = useState<keyof Prefs | null>(null);
  const [pending, startTransition] = useTransition();
  const isSaving = (key: keyof Prefs) => pending && saving === key;

  function save<K extends keyof Prefs>(key: K, value: Prefs[K], onSaved?: () => void) {
    const next = { ...prefs, [key]: value };
    setSaving(key);
    startTransition(async () => {
      const result = await saveSettingsAction(next);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setPrefs(next);
      onSaved?.();
      toast.success("Preferência salva");
    });
  }

  const timezones = TIMEZONES.some((tz) => tz.value === prefs.timezone) ? TIMEZONES : [...TIMEZONES, { value: prefs.timezone, label: prefs.timezone }];

  return (
    <SettingsGroup title="Treino">
      <TrainingDaysRow days={prefs.trainingDays} disabled={pending} saving={isSaving("trainingDays")} onSave={(days, close) => save("trainingDays", days, close)} />
      <ReminderRow time={prefs.reminderTime} disabled={pending} saving={isSaving("reminderTime")} onSave={(time, close) => save("reminderTime", time, close)} />
      <SettingsMenuRow
        icon={Weight}
        label="Incremento de carga"
        hint="Quanto subir ao chegar em 12 reps"
        value={String(prefs.weightIncrementKg)}
        valueLabel={kgLabel(prefs.weightIncrementKg)}
        options={INCREMENTS}
        disabled={pending}
        loading={isSaving("weightIncrementKg")}
        onChange={(kg) => save("weightIncrementKg", Number(kg))}
      />
      <SettingsMenuRow
        icon={Globe}
        label="Fuso horário"
        value={prefs.timezone}
        valueLabel={timezones.find((tz) => tz.value === prefs.timezone)?.label.split(" (")[0]}
        options={timezones}
        disabled={pending}
        loading={isSaving("timezone")}
        onChange={(timezone) => save("timezone", timezone)}
      />
    </SettingsGroup>
  );
}

type RowProps<T> = { disabled: boolean; saving: boolean; onSave: (value: T, close: () => void) => void };

function TrainingDaysRow({ days, disabled, saving, onSave }: RowProps<number[]> & { days: number[] }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(days);

  return (
    <EditDialog
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(days);
        setOpen(next);
      }}
      row={<SettingsRow icon={CalendarDays} label="Dias de treino" value={daysLabel(days)} />}
      title="Dias de treino"
      description={draft.length === 0 ? "Escolha pelo menos um dia." : `${draft.length} ${plural(draft.length, "dia", "dias")} por semana`}
      disabled={disabled}
      saving={saving}
      canSave={draft.length > 0 && draft.join() !== days.join()}
      onSubmit={() => onSave(draft, () => setOpen(false))}
    >
      <ToggleGroup
        type="multiple"
        variant="pill"
        size="xl"
        spacing={2}
        aria-label="Dias de treino"
        className="grid w-full grid-cols-7 gap-1 sm:gap-1.5"
        value={draft.map(String)}
        onValueChange={(next) => setDraft(next.map(Number).sort((a, b) => a - b))}
      >
        {WEEKDAYS.map((d) => (
          <ToggleGroupItem key={d.iso} value={String(d.iso)} aria-label={d.long} title={d.long} className="w-full min-w-0 px-0">
            {d.long[0].toUpperCase()}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </EditDialog>
  );
}

function ReminderRow({ time, disabled, saving, onSave }: RowProps<string> & { time: string }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(time);

  return (
    <EditDialog
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(time);
        setOpen(next);
      }}
      row={<SettingsRow icon={Clock} label="Horário do treino" value={time || "Sem lembrete"} />}
      title="Horário do treino"
      description="O lembrete chega no Telegram, nos seus dias de treino. Sem horário, não há lembrete."
      disabled={disabled}
      saving={saving}
      canSave={draft !== time}
      onSubmit={() => onSave(draft, () => setOpen(false))}
    >
      <Input type="time" aria-label="Horário do treino" value={draft} onChange={(e) => setDraft(e.target.value)} />
    </EditDialog>
  );
}

/** A row that opens a dialog with one field, saved by its button or by Enter. */
function EditDialog({
  open,
  onOpenChange,
  row,
  title,
  description,
  disabled,
  saving,
  canSave,
  onSubmit,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  row: React.ReactNode;
  title: string;
  description: string;
  disabled: boolean;
  saving: boolean;
  canSave: boolean;
  onSubmit: () => void;
  children: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger className={settingsRowClass} disabled={disabled && !open}>
        {row}
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSave && !disabled) onSubmit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <fieldset disabled={saving} className="min-w-0">
            {children}
          </fieldset>
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={saving}>
                Cancelar
              </Button>
            </DialogClose>
            <Button type="submit" disabled={!canSave} loading={saving}>
              Salvar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
