"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { openBillingPortalAction } from "@/app/(app)/actions";
import { useLeavePage } from "./use-leave-page";

/** Opens the Stripe portal and leaves the page. `opening` until the browser leaves. */
export function useBillingPortal() {
  const [asking, startTransition] = useTransition();
  const { leaving, leave } = useLeavePage();

  function openPortal() {
    startTransition(async () => {
      const result = await openBillingPortalAction();
      if (result.ok) leave(result.data.url);
      else toast.error(result.error);
    });
  }

  return { opening: asking || leaving, openPortal };
}
