"use client";

import { toast } from "sonner";
import { useRef, useTransition } from "react";
import { startCheckoutAction } from "@/app/(app)/actions";

export type Plan = "monthly" | "annual";

/** Opens Stripe Checkout for a plan and leaves the page. `pending` while the server answers. */
export function useCheckout() {
  const [pending, startTransition] = useTransition();
  // Idempotency-Key of the current checkout attempt: one UUID v4 per plan choice, resent on every retry (double
  // click, retry after an error), so the server opens Checkout once and answers every repeat the same way.
  const attempt = useRef<{ plan: Plan; key: string } | null>(null);

  function startCheckout(plan: Plan) {
    if (attempt.current?.plan !== plan) attempt.current = { plan, key: crypto.randomUUID() };
    const { key } = attempt.current;
    startTransition(async () => {
      const result = await startCheckoutAction({ plan, idempotencyKey: key });
      if (result.ok) window.location.assign(result.data.url);
      else {
        // The saved Session expired: the next click starts a new attempt with a fresh key.
        if (result.code === "checkout_expired") attempt.current = null;
        toast.error(result.error);
      }
    });
  }

  return { pending, startCheckout };
}
