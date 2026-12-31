"use client";

import { toast } from "sonner";
import { TelegramColorIcon } from "@/components/landing/icons";
import { CopyIcon } from "./icons";
import { Button } from "@/components/ui/button";
import { Badge, Card } from "./ui";
import { useTelegramLink } from "./use-telegram-link";

type Props = {
  /**
   * Clerk id of the signed-in user: generate the link on mount, so the steps show right away. The id scopes the saved
   * link, so another account in the same tab never reuses it.
   */
  autoGenerateFor: string | null;
};

/** Dashboard, while Telegram is not linked. In Configurações the connection is a row (`TelegramRow`). */
export function TelegramCard({ autoGenerateFor }: Props) {
  const { deepLink, pending, checking, generateLink, checkConnection } = useTelegramLink({ connected: false, autoGenerateFor });

  return (
    <Card>
      <div className="flex items-center justify-between gap-3 max-[22.4rem]:gap-2">
        <div className="flex min-w-0 items-center gap-3 max-[22.4rem]:gap-2">
          <TelegramColorIcon className="size-9 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-[16px] leading-5 font-bold sm:text-[17px]">Telegram</h2>
            <p className="mt-0.5 text-[12px] leading-4 text-muted-foreground sm:text-[13px]">Registre séries pelo chat</p>
          </div>
        </div>
        <Badge tone="warn">Não conectado</Badge>
      </div>

      {deepLink ? (
        <div className="mt-3">
          <p className="text-[13px] leading-5 text-muted-foreground">
            Abra o Telegram e toque em “Começar”. Vale por 15 min.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="default" asChild>
              <a href={deepLink} target="_blank" rel="noreferrer">
                Conectar Telegram
              </a>
            </Button>
            <Button variant="outline" onClick={() => navigator.clipboard.writeText(deepLink).then(() => toast.success("Link copiado"))}>
              <CopyIcon className="size-4" /> Copiar link
            </Button>
            <Button variant="outline" loading={checking} onClick={checkConnection}>
              Já conectei
            </Button>
            {/* The saved link may already be used or expired: a fresh one replaces it. */}
            <Button variant="ghost" loading={pending} onClick={() => generateLink()}>
              Gerar novo link
            </Button>
          </div>
        </div>
      ) : (
        <Button variant="default" onClick={() => generateLink()} loading={pending} className="mt-4">
          Conectar Telegram
        </Button>
      )}
    </Card>
  );
}
