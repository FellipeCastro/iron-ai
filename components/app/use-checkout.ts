"use client";

import { toast } from "sonner";
import { useRef, useState, useTransition } from "react";
import { startCheckoutAction } from "@/app/(app)/actions";
import { useLeavePage } from "./use-leave-page";

export type Plan = "monthly" | "annual";

/** Opens Stripe Checkout for a plan and leaves the page. `pending` until the browser leaves; `plan` is the one being opened. */
export function useCheckout() {
  const [opening, startTransition] = useTransition();
  const [plan, setPlan] = useState<Plan | null>(null);
  const { leaving, leave } = useLeavePage();
  const pending = opening || leaving;
  // Idempotency-Key of the current checkout attempt: one UUID v4 per plan choice, resent on every retry (double
  // click, retry after an error), so the server opens Checkout once and answers every repeat the same way.
  const attempt = useRef<{ plan: Plan; key: string } | null>(null);

  function startCheckout(plan: Plan) {
    if (attempt.current?.plan !== plan) attempt.current = { plan, key: crypto.randomUUID() };
    const { key } = attempt.current;
    setPlan(plan);
    startTransition(async () => {
      const result = await startCheckoutAction({ plan, idempotencyKey: key });
      if (result.ok) leave(result.data.url);
      else {
        // The saved Session expired: the next click starts a new attempt with a fresh key.
        if (result.code === "checkout_expired") attempt.current = null;
        toast.error(result.error);
      }
    });
  }

  return { pending, plan: pending ? plan : null, startCheckout };
}
