"use client";

import { Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { Settings } from "@/lib/data/types";
import { CopyIcon } from "./icons";
import { SettingsRow, settingsRowClass } from "./settings-list";
import { useTelegramLink } from "./use-telegram-link";

export function TelegramRow({ telegram, linkedSince }: { telegram: Settings["telegram"]; linkedSince: string | null }) {
  const { deepLink, pending, checking, generateLink, checkConnection, disconnect } = useTelegramLink({ connected: telegram.connected });

  const description = telegram.connected
    ? [telegram.username ?? "Conectado", linkedSince && `desde ${linkedSince}`].filter(Boolean).join(", ")
    : deepLink
      ? "Abra o Telegram e toque em “Começar”. Vale por 15 min."
      : "Conecte para registrar suas séries pelo chat.";

  return (
    <Dialog>
      <DialogTrigger className={settingsRowClass}>
        <SettingsRow icon={Send} label="Telegram" value={telegram.connected ? "Conectado" : "Não conectado"} />
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Telegram</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {/* The main action comes last in the code and first on screen. */}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="ghost">Fechar</Button>
          </DialogClose>
          {telegram.connected ? (
            <Button variant="outline" loading={pending} onClick={disconnect}>
              Desconectar
            </Button>
          ) : deepLink ? (
            <>
              {/* The link may already be used or expired: a fresh one replaces it. */}
              <Button variant="outline" loading={pending} disabled={checking} onClick={() => generateLink()}>
                Gerar novo link
              </Button>
              <Button variant="outline" onClick={() => navigator.clipboard.writeText(deepLink).then(() => toast.success("Link copiado"))}>
                <CopyIcon className="size-4" /> Copiar link
              </Button>
              <Button variant="outline" loading={checking} disabled={pending} onClick={checkConnection}>
                Já conectei
              </Button>
              <Button asChild>
                <a href={deepLink} target="_blank" rel="noreferrer">
                  Abrir Telegram
                </a>
              </Button>
            </>
          ) : (
            <Button loading={pending} onClick={() => generateLink()}>
              Conectar Telegram
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
