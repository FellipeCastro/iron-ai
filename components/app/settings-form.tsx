"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteAccountAction, saveSettingsAction } from "@/app/(app)/actions";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import type { Settings } from "@/lib/data/types";
import { WEEKDAYS, plural } from "@/lib/format";
import { PRIVACY_URL, TERMS_URL } from "@/lib/routes";
import { Clock, MessageSquare, ShieldCheck, Trash2 } from "lucide-react";
import { AccountCard } from "./account-card";
import { BillingCard } from "./billing-card";
import { FeedbackButton } from "./feedback-button";
import { TelegramCard } from "./telegram-card";
import { Card, CardTitle } from "./ui";

const TIMEZONES = [
  { value: "America/Sao_Paulo", label: "Brasília (GMT−3)" },
  { value: "America/Manaus", label: "Manaus (GMT−4)" },
  { value: "America/Rio_Branco", label: "Rio Branco (GMT−5)" },
  { value: "America/Noronha", label: "Fernando de Noronha (GMT−2)" },
  { value: "Europe/Lisbon", label: "Lisboa" },
];

const INCREMENTS = [1, 2, 2.5, 5];
const CONFIRM_WORD = "EXCLUIR";

export function SettingsForm({
  initial,
  linkedSince,
  checkout,
  verifyUrl,
}: {
  initial: Settings;
  linkedSince: string | null;
  checkout?: string;
  verifyUrl?: string;
}) {
  const [prefs, setPrefs] = useState({
    timezone: initial.timezone,
    reminderTime: initial.reminderTime,
    trainingDays: initial.trainingDays,
    weightIncrementKg: initial.weightIncrementKg,
  });
  const [savedPrefs, setSavedPrefs] = useState(prefs);
  const [confirmText, setConfirmText] = useState("");
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  const dirty = JSON.stringify(prefs) !== JSON.stringify(savedPrefs);
  const timezones = TIMEZONES.some((tz) => tz.value === initial.timezone)
    ? TIMEZONES
    : [...TIMEZONES, { value: initial.timezone, label: initial.timezone }];

  function savePrefs() {
    startTransition(async () => {
      const result = await saveSettingsAction(prefs);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setSavedPrefs(prefs);
      toast.success("Preferências salvas");
    });
  }

  function deleteAccount() {
    startTransition(async () => {
      const result = await deleteAccountAction();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      router.replace("/");
    });
  }

  return (
    <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 sm:mt-5 sm:gap-4">
      <AccountCard className="lg:hidden" />

      {/* Preferences */}
      <Card>
        <CardTitle title="Dias e horário de treino" subtitle="Lembrete no Telegram" icon={Clock} />

        <div className="mt-3 grid gap-4 border-t border-dashed pt-3">
          {/* min-w-0: a fieldset is as wide as its content by default and overflows narrow phones. */}
          <fieldset className="min-w-0">
            <legend className="text-[14px] font-semibold">Dias de treino</legend>
            <ToggleGroup
              type="multiple"
              variant="pill"
              size="xl"
              spacing={2}
              className="mt-2 grid w-full grid-cols-7 gap-1.5 sm:flex sm:w-fit sm:flex-wrap sm:gap-2"
              value={prefs.trainingDays.map(String)}
              onValueChange={(days) => setPrefs((p) => ({ ...p, trainingDays: days.map(Number).sort((a, b) => a - b) }))}
            >
              {WEEKDAYS.map((d) => (
                <ToggleGroupItem key={d.iso} value={String(d.iso)} aria-label={d.long} className="w-full min-w-0 px-0 max-sm:text-[13px] sm:w-12">
                  {d.short}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <p className="mt-1.5 text-[12px] text-subtle">{prefs.trainingDays.length === 0 ? "Escolha pelo menos um dia." : `${prefs.trainingDays.length} ${plural(prefs.trainingDays.length, "dia", "dias")} por semana`}</p>
          </fieldset>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="reminder-time" className="text-[14px] font-semibold">
                Horário do treino
              </Label>
              <Input
                id="reminder-time"
                type="time"
                value={prefs.reminderTime}
                onChange={(e) => setPrefs({ ...prefs, reminderTime: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="timezone" className="text-[14px] font-semibold">
                Fuso horário
              </Label>
              <Select value={prefs.timezone} onValueChange={(timezone) => setPrefs({ ...prefs, timezone })}>
                <SelectTrigger id="timezone" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {timezones.map((tz) => (
                    <SelectItem key={tz.value} value={tz.value}>
                      {tz.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <fieldset className="min-w-0">
            <legend className="text-[14px] font-semibold">Incremento de carga</legend>
            <p className="text-[12px] text-subtle">Ao chegar em 12 reps.</p>
            <ToggleGroup
              type="single"
              variant="pill"
              size="xl"
              spacing={2}
              className="mt-2 grid w-full grid-cols-4 gap-1.5 sm:flex sm:w-fit sm:flex-wrap sm:gap-2"
              value={String(prefs.weightIncrementKg)}
              // Radix emits "" when the active item is clicked again; an increment must always be chosen.
              onValueChange={(kg) => kg && setPrefs({ ...prefs, weightIncrementKg: Number(kg) })}
            >
              {INCREMENTS.map((kg) => (
                <ToggleGroupItem key={kg} value={String(kg)} className="w-full px-0 max-sm:text-[13px] sm:w-auto sm:px-4">
                  +{String(kg).replace(".", ",")} kg
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </fieldset>
        </div>

        <div className="mt-4 flex flex-wrap gap-2 border-t border-dashed pt-3">
          <Button disabled={!dirty || prefs.trainingDays.length === 0} loading={pending} onClick={savePrefs}>
            Salvar alterações
          </Button>
          {dirty && (
            <Button variant="outline" onClick={() => setPrefs(savedPrefs)}>
              Descartar
            </Button>
          )}
        </div>
      </Card>

      <TelegramCard telegram={initial.telegram} linkedSince={linkedSince} usage={initial.usage} />

      <BillingCard billing={initial.billing} timezone={initial.timezone} checkout={checkout} verifyUrl={verifyUrl} />

      <Card>
        <CardTitle title="Feedback" subtitle="Problemas e ideias" icon={MessageSquare} action={<FeedbackButton />} />
      </Card>

      <Card>
        <CardTitle title="Privacidade e termos" subtitle="Dados e regras de uso" icon={ShieldCheck} />
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" asChild className="max-sm:px-3">
            <Link href={PRIVACY_URL}>Política de privacidade</Link>
          </Button>
          <Button variant="outline" asChild className="max-sm:px-3">
            <Link href={TERMS_URL}>Termos de serviço</Link>
          </Button>
        </div>
      </Card>

      {/* Danger zone */}
      <Card className="border-danger-border">
        <CardTitle
          title="Excluir conta"
          subtitle="Apaga tudo, sem volta"
          icon={Trash2}
          tone="warn"
        />
        <AlertDialog onOpenChange={(open) => !open && setConfirmText("")}>
          <AlertDialogTrigger asChild>
            <Button variant="outline" className="mt-3 border-danger-border text-danger hover:text-danger">
              Excluir minha conta
            </Button>
          </AlertDialogTrigger>
          {/* Phones: near the top, so the keyboard does not cover the field and the buttons. */}
          <AlertDialogContent className="max-sm:top-[max(1rem,env(safe-area-inset-top))] max-sm:translate-y-0">
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir sua conta?</AlertDialogTitle>
              <AlertDialogDescription>
                Todos os seus dados serão apagados. Não dá para desfazer.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="grid gap-1.5">
              <Label htmlFor="confirm-delete" className="text-[14px] font-normal text-strong">
                Digite <span className="font-semibold text-foreground">{CONFIRM_WORD}</span> para confirmar
              </Label>
              <Input id="confirm-delete" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="done" />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              {/* A plain button, not AlertDialogAction: the dialog must stay open while the deletion runs. */}
              <Button variant="destructive" disabled={pending || confirmText.trim().toUpperCase() !== CONFIRM_WORD} onClick={deleteAccount}>
                Excluir definitivamente
              </Button>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </Card>
    </div>
  );
}
