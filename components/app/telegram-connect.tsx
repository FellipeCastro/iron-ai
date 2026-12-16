"use client";

import { toast } from "sonner";
import { useState, useTransition } from "react";
import { createTelegramLinkAction } from "@/app/(app)/actions";
import { ArrowRightIcon, TelegramColorIcon } from "@/components/landing/icons";
import { Button } from "@/components/ui/button";
import { TelegramCard } from "./telegram-card";

/** Dashboard entry point while Telegram is not linked: the pill opens the same card as Settings, right below it. */
export function TelegramConnect() {
  const [deepLink, setDeepLink] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function open() {
    startTransition(async () => {
      const result = await createTelegramLinkAction();
      if (result.ok) setDeepLink(result.data.url);
      else toast.error(result.error);
    });
  }

  return (
    <>
      {!deepLink && (
        <Button
          variant="outline"
          size="sm"
          onClick={open}
          disabled={pending}
          className="rounded-md bg-card shadow-xs hover:border-line hover:bg-muted"
        >
          <TelegramColorIcon className="size-5" />
          Conectar Telegram
          <ArrowRightIcon className="size-4" />
        </Button>
      )}
      {deepLink && (
        <div className="w-full basis-full">
          <TelegramCard telegram={{ connected: false, username: null, linkedAt: null }} initialDeepLink={deepLink} />
        </div>
      )}
    </>
  );
}
