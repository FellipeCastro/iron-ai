"use client";

import { CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { Billing } from "@/lib/data/types";
import { formatDate } from "@/lib/format";
import { PLAN_NAME } from "./billing-card";
import { SettingsRow, settingsRowClass } from "./settings-list";
import { useBillingPortal } from "./use-billing-portal";

function statusLabel(billing: Billing) {
  if (!billing.status) return "Acesso gratuito";
  if (billing.cancelAtPeriodEnd) return "Cancelada";
  if (billing.status === "trialing") return "Teste grátis";
  return billing.plan ? PLAN_NAME[billing.plan] : "Ativa";
}

function accessLine(billing: Billing, day: (iso: string) => string) {
  if (!billing.status) return "Acesso total ao Iron AI. Aproveite!";
  if (billing.status === "trialing") {
    const end = day(billing.trialEnd ?? billing.currentPeriodEnd!);
    return billing.cancelAtPeriodEnd ? `Teste cancelado: acesso até ${end}, nada será cobrado.` : `Teste grátis até ${end}. Cancele quando quiser.`;
  }
  if (billing.cancelAtPeriodEnd) return `Cancelada: você continua com acesso até ${day(billing.currentPeriodEnd!)}.`;
  return `Próxima cobrança em ${day(billing.currentPeriodEnd!)}.`;
}

/** The subscription while all is well. When it needs something from the user, the page shows `BillingCard` instead. */
export function BillingRow({ billing, timezone }: { billing: Billing; timezone: string }) {
  const { opening, openPortal } = useBillingPortal();
  const day = (iso: string) => formatDate(iso, timezone, { day: "2-digit", month: "long", year: "numeric" });

  return (
    <Dialog>
      <DialogTrigger className={settingsRowClass}>
        <SettingsRow icon={CreditCard} label="Assinatura" value={statusLabel(billing)} />
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{billing.status && billing.plan ? `Plano ${PLAN_NAME[billing.plan]}` : "Assinatura"}</DialogTitle>
          <DialogDescription>{accessLine(billing, day)}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Fechar</Button>
          </DialogClose>
          {/* Free access from before billing: there is nothing to manage in Stripe. */}
          {billing.status && (
            <Button loading={opening} onClick={openPortal}>
              Gerenciar assinatura
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
