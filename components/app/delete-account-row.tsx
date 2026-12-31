"use client";

import { Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteAccountAction } from "@/app/(app)/actions";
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
import { SettingsRow, settingsRowClass } from "./settings-list";

const CONFIRM_WORD = "EXCLUIR";

export function DeleteAccountRow() {
  const [confirmText, setConfirmText] = useState("");
  const [deleting, startDeleting] = useTransition();
  const router = useRouter();

  function deleteAccount() {
    startDeleting(async () => {
      const result = await deleteAccountAction();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      // React only keeps `deleting` on after an await inside a transition of its own.
      startDeleting(() => router.replace("/"));
    });
  }

  return (
    <AlertDialog onOpenChange={(open) => !open && setConfirmText("")}>
      <AlertDialogTrigger className={settingsRowClass}>
        <SettingsRow icon={Trash2} label="Excluir conta" danger />
      </AlertDialogTrigger>
      {/* Phones: near the top, so the keyboard does not cover the field and the buttons. */}
      <AlertDialogContent className="max-sm:top-[max(1rem,env(safe-area-inset-top))] max-sm:translate-y-0">
        <AlertDialogHeader>
          <AlertDialogTitle>Excluir sua conta?</AlertDialogTitle>
          <AlertDialogDescription>Todos os seus dados serão apagados. Não dá para desfazer.</AlertDialogDescription>
        </AlertDialogHeader>
        <div className="grid gap-1.5">
          <Label htmlFor="confirm-delete" className="text-[13px] font-normal text-strong">
            Digite <span className="font-semibold text-foreground">{CONFIRM_WORD}</span> para confirmar
          </Label>
          <Input id="confirm-delete" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} enterKeyHint="done" />
        </div>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
          {/* A plain button, not AlertDialogAction: the dialog must stay open while the deletion runs. */}
          <Button variant="destructive" disabled={confirmText.trim().toUpperCase() !== CONFIRM_WORD} loading={deleting} onClick={deleteAccount}>
            Excluir definitivamente
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
