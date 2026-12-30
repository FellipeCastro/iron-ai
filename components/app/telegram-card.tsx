"use client";

import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { createTelegramLinkAction, disconnectTelegramAction } from "@/app/(app)/actions";
import type { Settings } from "@/lib/data/types";
import { TelegramColorIcon } from "@/components/landing/icons";
import { CopyIcon } from "./icons";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Badge, Card } from "./ui";

type Props = {
  telegram: Settings["telegram"];
  linkedSince?: string | null;
  usage?: Settings["usage"];
  /**
   * Clerk id of the signed-in user: generate the link on mount, so the steps show right away (dashboard, while
   * Telegram is not linked). The id scopes the saved link, so another account in the same tab never reuses it.
   */
  autoGenerateFor?: string | null;
};

/** The link token lasts 15 min; reusing it across reloads keeps each visit from spending one of the user's link attempts. */
const LINK_KEY = "iron:telegram-link";
const LINK_REUSE_MS = 14 * 60_000;

function cachedLink(owner: string): string | null {
  try {
    const saved = JSON.parse(sessionStorage.getItem(LINK_KEY) ?? "null") as { url: string; at: number; owner?: string } | null;
    return saved?.owner === owner && Date.now() - saved.at < LINK_REUSE_MS ? saved.url : null;
  } catch {
    return null;
  }
}

function saveLink(url: string | null, owner?: string | null) {
  try {
    if (url && owner) sessionStorage.setItem(LINK_KEY, JSON.stringify({ url, at: Date.now(), owner }));
    else sessionStorage.removeItem(LINK_KEY);
  } catch {
    // Storage blocked: the link just isn't reused.
  }
}

export function TelegramCard({ telegram, linkedSince = null, usage, autoGenerateFor = null }: Props) {
  const [deepLink, setDeepLink] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [checking, startChecking] = useTransition();
  const router = useRouter();

  function generateLink({ silent = false, reuse = false } = {}) {
    startTransition(async () => {
      const cached = reuse && autoGenerateFor ? cachedLink(autoGenerateFor) : null;
      if (cached) {
        setDeepLink(cached);
        return;
      }
      const result = await createTelegramLinkAction();
      if (result.ok) {
        setDeepLink(result.data.url);
        saveLink(result.data.url, autoGenerateFor);
      } else if (!silent) toast.error(result.error);
    });
  }

  useEffect(() => {
    if (telegram.connected) {
      saveLink(null);
      return;
    }
    // A failure here leaves the "Conectar Telegram" button, which reports the error when tapped.
    if (autoGenerateFor) generateLink({ silent: true, reuse: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on mount and when the connection changes
  }, [telegram.connected]);

  function disconnect() {
    startTransition(async () => {
      const result = await disconnectTelegramAction();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setDeepLink(null);
      saveLink(null);
      toast.success("Telegram desconectado");
    });
  }

  return (
    <Card>
      <div className="flex items-center justify-between gap-3 max-[22.4rem]:gap-2">
        <div className="flex min-w-0 items-center gap-3 max-[22.4rem]:gap-2">
          <TelegramColorIcon className="size-9 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-[16px] leading-5 font-bold sm:text-[17px]">Telegram</h2>
            <p className={cn("mt-0.5 text-[12px] leading-4 text-muted-foreground sm:text-[13px]", telegram.connected && "truncate")}>
              {telegram.connected ? telegram.username : "Registre séries pelo chat"}
            </p>
            {telegram.connected && linkedSince && <p className="text-[12px] leading-4 text-muted-foreground">Desde {linkedSince}</p>}
          </div>
        </div>
        {telegram.connected ? (
          <Badge tone="good">
            ● Conectado
          </Badge>
        ) : (
          <Badge tone="warn">
            Não conectado
          </Badge>
        )}
      </div>

      {telegram.connected ? (
        <div className="mt-4">
          <Button variant="outline" size="sm" loading={pending} onClick={disconnect}>
            Desconectar
          </Button>
        </div>
      ) : deepLink ? (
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
            <Button variant="outline" loading={checking} onClick={() => startChecking(() => router.refresh())}>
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
