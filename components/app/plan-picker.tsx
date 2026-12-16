"use client";

import { toast } from "sonner";
import { useRef, useState, useTransition } from "react";
import { startCheckoutAction } from "@/app/(app)/actions";
import { ANNUAL_PRICE, MONTHLY_PRICE } from "@/lib/pricing";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";

type Plan = "monthly" | "annual";

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const plans: { plan: Plan; name: string; price: string; period: string; note: string; badge?: string }[] = [
  { plan: "monthly", name: "Mensal", price: brl(MONTHLY_PRICE), period: "/ mês", note: "Sem fidelidade. Cancele quando quiser." },
  {
    plan: "annual",
    name: "Anual",
    price: brl(ANNUAL_PRICE),
    period: "/ ano",
    note: `Equivale a ${brl(ANNUAL_PRICE / 12)} por mês. Economize ${brl(MONTHLY_PRICE * 12 - ANNUAL_PRICE)}.`,
    badge: "Melhor valor",
  },
];

/** Pick monthly or annual, then continue to Stripe Checkout (the first charge happens there). */
export function PlanPicker({ initial }: { initial: Plan }) {
  const [selected, setSelected] = useState<Plan>(initial);
  const [pending, startTransition] = useTransition();
  // Idempotency-Key of the current checkout attempt: one UUID v4 per plan choice, resent on every retry (double
  // click, retry after an error), so the server opens Checkout once and answers every repeat the same way.
  const attempt = useRef<{ plan: Plan; key: string } | null>(null);

  function continueToCheckout() {
    if (attempt.current?.plan !== selected) attempt.current = { plan: selected, key: crypto.randomUUID() };
    const { key } = attempt.current;
    startTransition(async () => {
      const result = await startCheckoutAction({ plan: selected, idempotencyKey: key });
      if (result.ok) window.location.assign(result.data.url);
      else {
        // The saved Session expired: the next click starts a new attempt with a fresh key.
        if (result.code === "checkout_expired") attempt.current = null;
        toast.error(result.error);
      }
    });
  }

  return (
    <div>
      <RadioGroup aria-label="Plano" value={selected} onValueChange={(v) => setSelected(v as Plan)} className="grid gap-5 md:grid-cols-2">
        {plans.map((p) => {
          const on = selected === p.plan;
          return (
            <label
              key={p.plan}
              htmlFor={`plan-${p.plan}`}
              className={cn(
                "relative flex cursor-pointer flex-col overflow-hidden rounded-lg border bg-card px-7 pt-8 pb-7 shadow-panel transition duration-200 has-focus-visible:ring-2 has-focus-visible:ring-ring",
                on ? "border-primary shadow-panel-hover ring-1 ring-primary" : "hover:-translate-y-1 hover:border-line hover:shadow-panel-hover",
              )}
            >
              {p.badge && (
                <span className="absolute top-0 right-0 rounded-bl-md bg-brand px-3 py-1 text-[11px] font-bold tracking-wider text-white uppercase">
                  {p.badge}
                </span>
              )}
              <span className="flex items-center justify-between gap-4">
                <span className="text-[18px] font-bold">{p.name}</span>
                {/* The ring on the card shows focus, so the radio itself needs none. */}
                <RadioGroupItem id={`plan-${p.plan}`} value={p.plan} aria-label={p.name} className="focus-visible:ring-0" />
              </span>
              <span className="mt-4 flex items-baseline gap-1.5">
                <span className="text-[40px] leading-none font-bold tracking-tight">{p.price}</span>
                <span className="text-[16px] text-muted-foreground">{p.period}</span>
              </span>
              <span className="mt-4 border-t border-dashed pt-4 text-[14px] text-muted-foreground">{p.note}</span>
            </label>
          );
        })}
      </RadioGroup>

      <div className="mt-8 flex flex-col items-center gap-3">
        <Button size="lg" disabled={pending} onClick={continueToCheckout} className="px-8">
          {pending ? "Abrindo pagamento…" : "Assinar agora"}
        </Button>
        <p className="text-center text-[14px] text-muted-foreground">
          Cobrança imediata no cartão. Você pode cancelar a qualquer momento.
        </p>
      </div>
    </div>
  );
}
