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
import { WEEKDAYS } from "@/lib/format";
import { PRIVACY_URL, TERMS_URL } from "@/lib/routes";
import { Clock, MessageSquare, ShieldCheck, Trash2 } from "lucide-react";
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

export function SettingsForm({ initial, linkedSince, checkout }: { initial: Settings; linkedSince: string | null; checkout?: string }) {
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
    <div className="mt-8 grid gap-6">
      {/* Preferences */}
      <Card>
        <CardTitle title="Dias e horário de treino" subtitle="Avisamos no Telegram na hora do seu treino, nos dias escolhidos." icon={Clock} />

        <div className="mt-6 grid gap-8 border-t border-dashed pt-6">
          <fieldset>
            <legend className="text-[15px] font-semibold">Dias de treino</legend>
            <ToggleGroup
              type="multiple"
              variant="pill"
              size="xl"
              spacing={2}
              className="mt-3 grid w-full grid-cols-7 gap-1.5 sm:flex sm:w-fit sm:flex-wrap sm:gap-2"
              value={prefs.trainingDays.map(String)}
              onValueChange={(days) => setPrefs((p) => ({ ...p, trainingDays: days.map(Number).sort((a, b) => a - b) }))}
            >
              {WEEKDAYS.map((d) => (
                <ToggleGroupItem key={d.iso} value={String(d.iso)} aria-label={d.long} className="w-full min-w-0 px-0 sm:w-14">
                  {d.short}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
            <p className="mt-2 text-[13px] text-subtle">{prefs.trainingDays.length} dias por semana</p>
          </fieldset>

          <div className="grid gap-6 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="reminder-time" className="text-[15px] font-semibold">
                Horário do treino
              </Label>
              <Input
                id="reminder-time"
                type="time"
                value={prefs.reminderTime}
                onChange={(e) => setPrefs({ ...prefs, reminderTime: e.target.value })}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="timezone" className="text-[15px] font-semibold">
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

          <fieldset>
            <legend className="text-[15px] font-semibold">Incremento de carga</legend>
            <p className="mt-1 text-[13px] text-subtle">Quanto a carga sobe quando você chega a 12 repetições.</p>
            <ToggleGroup
              type="single"
              variant="pill"
              size="xl"
              spacing={2}
              className="mt-3 flex-wrap"
              value={String(prefs.weightIncrementKg)}
              // Radix emits "" when the active item is clicked again; an increment must always be chosen.
              onValueChange={(kg) => kg && setPrefs({ ...prefs, weightIncrementKg: Number(kg) })}
            >
              {INCREMENTS.map((kg) => (
                <ToggleGroupItem key={kg} value={String(kg)}>
                  +{String(kg).replace(".", ",")} kg
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </fieldset>
        </div>

        <div className="mt-8 flex flex-wrap gap-3 border-t border-dashed pt-6">
          <Button disabled={!dirty || pending || prefs.trainingDays.length === 0} onClick={savePrefs}>
            Salvar alterações
          </Button>
          {dirty && (
            <Button variant="outline" onClick={() => setPrefs(savedPrefs)}>
              Descartar
            </Button>
          )}
        </div>
      </Card>

      <BillingCard billing={initial.billing} timezone={initial.timezone} checkout={checkout} />

      <TelegramCard telegram={initial.telegram} linkedSince={linkedSince} usage={initial.usage} />

      <Card>
        <CardTitle title="Feedback" subtitle="Encontrou um problema ou tem uma ideia? Conte pra gente, cada mensagem é lida." icon={MessageSquare} />
        <div className="mt-6">
          <FeedbackButton />
        </div>
      </Card>

      <Card>
        <CardTitle title="Privacidade e termos" subtitle="Como tratamos seus dados e as regras de uso do Iron AI." icon={ShieldCheck} />
        <div className="mt-6 flex flex-wrap gap-3">
          <Button variant="outline" asChild>
            <Link href={PRIVACY_URL}>Política de privacidade</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href={TERMS_URL}>Termos de serviço</Link>
          </Button>
        </div>
      </Card>

      {/* Danger zone */}
      <Card className="border-danger-border">
        <CardTitle
          title="Excluir conta"
          subtitle="Apaga de forma definitiva seus treinos, histórico, metas e o vínculo com o Telegram."
          icon={Trash2}
          tone="warn"
        />
        <AlertDialog onOpenChange={(open) => !open && setConfirmText("")}>
          <AlertDialogTrigger asChild>
            <Button variant="outline" className="mt-6 border-danger-border text-danger hover:text-danger">
              Excluir minha conta
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Excluir sua conta?</AlertDialogTitle>
              <AlertDialogDescription>
                Seus treinos, histórico, metas e o vínculo com o Telegram serão apagados de forma definitiva. Não dá para desfazer.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="grid gap-2">
              <Label htmlFor="confirm-delete" className="text-[14px] font-normal text-strong">
                Digite <span className="font-semibold text-foreground">{CONFIRM_WORD}</span> para confirmar
              </Label>
              <Input id="confirm-delete" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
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
