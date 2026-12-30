"use client";

import { useState } from "react";
import { ANNUAL_PRICE, MONTHLY_PRICE, TRIAL_DAYS } from "@/lib/pricing";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import { useCheckout, type Plan } from "./use-checkout";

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

/**
 * Pick monthly or annual, then continue to Stripe Checkout. `trial` only changes the copy: the server decides at
 * Checkout whether the subscription starts with the free trial.
 */
export function PlanPicker({ initial, trial }: { initial: Plan; trial: boolean }) {
  const [selected, setSelected] = useState<Plan>(initial);
  const { pending, startCheckout } = useCheckout();

  return (
    <div>
      <RadioGroup aria-label="Plano" value={selected} onValueChange={(v) => setSelected(v as Plan)} className="grid gap-4 md:grid-cols-2">
        {plans.map((p) => {
          const on = selected === p.plan;
          return (
            <label
              key={p.plan}
              htmlFor={`plan-${p.plan}`}
              className={cn(
                "relative flex cursor-pointer flex-col rounded-card border bg-card p-5 sm:p-6 shadow-panel transition duration-200 has-focus-visible:ring-2 has-focus-visible:ring-ring",
                on ? "border-primary shadow-panel-hover ring-1 ring-primary" : "hover:-translate-y-1 hover:border-line hover:shadow-panel-hover",
              )}
            >
              {p.badge && (
                <span className="absolute -top-3 left-5 sm:left-6 rounded-full bg-brand px-3 py-1 text-[11px] font-semibold tracking-wide text-white uppercase">
                  {p.badge}
                </span>
              )}
              <span className="flex items-center justify-between gap-4">
                <span className="text-[16px] font-bold sm:text-[17px]">{p.name}</span>
                {/* The ring on the card shows focus, so the radio itself needs none. */}
                <RadioGroupItem id={`plan-${p.plan}`} value={p.plan} aria-label={p.name} className="focus-visible:ring-0" />
              </span>
              <span className="mt-2 flex items-baseline gap-1.5">
                <span className="text-[28px] leading-9 font-bold tracking-tight sm:text-[32px]">{p.price}</span>
                <span className="text-[14px] whitespace-nowrap text-muted-foreground">{p.period}</span>
              </span>
              <span className="mt-2 text-[13px] leading-5 text-muted-foreground">{p.note}</span>
            </label>
          );
        })}
      </RadioGroup>

      <div className="mt-6 flex flex-col items-center gap-3">
        <Button size="lg" loading={pending} onClick={() => startCheckout(selected)} className="px-8 max-sm:w-full">
          {pending ? "Abrindo pagamento…" : trial ? "Começar teste grátis" : "Assinar agora"}
        </Button>
        <p className="text-center text-[13px] leading-5 text-muted-foreground">
          {trial
            ? `Você não paga nada hoje. O teste grátis dura ${TRIAL_DAYS} dias e você cancela quando quiser.`
            : "Cobrança imediata no cartão. Você pode cancelar a qualquer momento."}
        </p>
      </div>
    </div>
  );
}
