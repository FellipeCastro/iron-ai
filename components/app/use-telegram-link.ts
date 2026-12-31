"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { createTelegramLinkAction, disconnectTelegramAction } from "@/app/(app)/actions";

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

/** Links the account to the bot: creates the deep link, checks whether it was used and disconnects. `autoGenerateFor`: see `TelegramCard`. */
export function useTelegramLink({ connected, autoGenerateFor = null }: { connected: boolean; autoGenerateFor?: string | null }) {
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
    if (connected) {
      saveLink(null);
      return;
    }
    // A failure here leaves the "Conectar Telegram" button, which reports the error when tapped.
    if (autoGenerateFor) generateLink({ silent: true, reuse: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on mount and when the connection changes
  }, [connected]);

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

  const checkConnection = () => startChecking(() => router.refresh());

  return { deepLink, pending, checking, generateLink, checkConnection, disconnect };
}
