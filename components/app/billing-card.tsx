"use client";

import { toast } from "sonner";
import { useTransition, type MouseEvent } from "react";
import { openBillingPortalAction } from "@/app/(app)/actions";
import { ANNUAL_PRICE, MONTHLY_PRICE, TRIAL_DAYS } from "@/lib/pricing";
import type { Billing } from "@/lib/data/types";
import { formatDate } from "@/lib/format";
import { CreditCard } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Badge, Card, CardTitle } from "./ui";
import { useCheckout } from "./use-checkout";
import { useLeavePage } from "./use-leave-page";

const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const PLAN_NAME = { monthly: "Mensal", annual: "Anual" } as const;

/** The line under the title while the subscription grants access. */
function accessLine(billing: Billing, day: (iso: string) => string) {
  if (billing.status === "past_due") return "Não conseguimos cobrar seu cartão. Atualize a forma de pagamento para não perder o acesso.";
  if (billing.status === "trialing") {
    const end = day(billing.trialEnd ?? billing.currentPeriodEnd!);
    return billing.cancelAtPeriodEnd ? `Teste cancelado: acesso até ${end}, nada será cobrado.` : `Teste grátis até ${end}. Cancele quando quiser.`;
  }
  if (billing.cancelAtPeriodEnd) return `Cancelada: você continua com acesso até ${day(billing.currentPeriodEnd!)}.`;
  return `Próxima cobrança em ${day(billing.currentPeriodEnd!)}.`;
}

function accessBadge(status: string | null) {
  if (status === "past_due") return <Badge tone="warn">Pagamento pendente</Badge>;
  if (status === "trialing") return <Badge tone="good">Teste grátis</Badge>;
  return <Badge tone="good">● Ativa</Badge>;
}

type BillingCardProps = {
  billing: Billing;
  timezone: string;
  checkout?: string;
  /** Checks again a purchase the server could not check when the customer came back from Stripe. */
  verifyUrl?: string;
};

export function BillingCard({ billing, timezone, checkout, verifyUrl }: BillingCardProps) {
  const [askingPortal, startTransition] = useTransition();
  const portal = useLeavePage();
  const verify = useLeavePage();
  const openingPortal = askingPortal || portal.leaving;
  const { pending: openingCheckout, plan: openingPlan, startCheckout } = useCheckout();
  const pending = openingPortal || openingCheckout || verify.leaving;
  const day = (iso: string) => formatDate(iso, timezone, { day: "2-digit", month: "long", year: "numeric" });

  function openPortal() {
    startTransition(async () => {
      const result = await openBillingPortalAction();
      if (result.ok) portal.leave(result.data.url);
      else toast.error(result.error);
    });
  }

  function onVerifyClick(e: MouseEvent) {
    if (pending) e.preventDefault();
    // With a modifier key the link opens elsewhere and this page stays.
    else if (!e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) verify.markLeaving();
  }

  if (billing.complimentary && !billing.status) {
    return (
      <Card>
        <CardTitle title="Assinatura" subtitle="Iron AI" icon={CreditCard} action={<Badge tone="good">Acesso gratuito</Badge>} />
        <p className="mt-3 text-[13px] leading-5 text-muted-foreground">Acesso total ao Iron AI. Aproveite!</p>
      </Card>
    );
  }

  if (billing.hasAccess) {
    return (
      <Card>
        <CardTitle
          title="Assinatura"
          icon={CreditCard}
          subtitle={billing.plan ? `Plano ${PLAN_NAME[billing.plan]}` : "Iron AI"}
          action={accessBadge(billing.status)}
        />
        <p className="mt-3 text-[13px] leading-5 text-muted-foreground">{accessLine(billing, day)}</p>
        <div className="mt-4">
          <Button variant={billing.status === "past_due" ? "default" : "outline"} loading={openingPortal} onClick={openPortal}>
            Gerenciar assinatura
          </Button>
        </div>
      </Card>
    );
  }

  // Grace ended with the card still failing. The subscription still exists in Stripe, so a new plan would bill twice:
  // checkout sends past_due users to their open invoice instead (lib/services/billing.ts, openCheckout).
  if (billing.status === "past_due") {
    return (
      <Card>
        <CardTitle
          title="Assinatura"
          icon={CreditCard}
          subtitle={billing.plan ? `Plano ${PLAN_NAME[billing.plan]}` : "Iron AI"}
          action={<Badge tone="warn">Acesso suspenso</Badge>}
        />
        <p className="mt-3 text-[13px] leading-5 text-muted-foreground">
          Não conseguimos cobrar seu cartão e o acesso foi suspenso. Pague a fatura pendente para voltar a usar o Iron AI.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button disabled={pending} loading={openingCheckout} onClick={() => startCheckout(billing.plan ?? "monthly")}>
            Pagar fatura pendente
          </Button>
          <Button variant="outline" disabled={pending} loading={openingPortal} onClick={openPortal}>
            Gerenciar assinatura
          </Button>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      <CardTitle
        title="Assinatura"
        icon={CreditCard}
        subtitle={
          billing.status
            ? "Assinatura encerrada"
            : billing.trialEligible
              ? `Teste grátis de ${TRIAL_DAYS} dias em qualquer plano. Cancele quando quiser.`
              : "Tudo liberado. Cancele quando quiser."
        }
      />
      {checkout === "error" && (
        <p className="mt-4 rounded-xl border border-danger-border bg-danger-bg px-3.5 py-2.5 text-[13px] text-danger">
          Não foi possível abrir o pagamento agora. Escolha um plano abaixo para tentar de novo.
        </p>
      )}
      {checkout === "success" && (
        <p className="mt-4 rounded-xl border border-success/20 bg-success-bg px-3.5 py-2.5 text-[13px] text-success">
          Tudo certo! Estamos ativando seu acesso, atualize a página em alguns segundos.
        </p>
      )}
      {verifyUrl && (
        <div className="mt-4 rounded-xl border border-border bg-secondary px-3.5 py-2.5 text-[13px] text-strong">
          <p>Um problema no servidor nos impediu de verificar seu pagamento. Se você já pagou, verifique de novo antes de escolher outro plano.</p>
          {/* A plain anchor, not a Link: the route syncs the subscription, so it must not be prefetched. */}
          <Button asChild variant="outline" size="sm" className="mt-4 aria-disabled:pointer-events-none aria-disabled:opacity-40 aria-disabled:aria-busy:opacity-70">
            <a href={verifyUrl} aria-disabled={pending || undefined} aria-busy={verify.leaving || undefined} onClick={onVerifyClick}>
              {verify.leaving && <Spinner />}
              Verificar pagamento
            </a>
          </Button>
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button disabled={pending} loading={openingPlan === "monthly"} onClick={() => startCheckout("monthly")}>
          Mensal · {brl(MONTHLY_PRICE)}/mês
        </Button>
        <Button variant="outline" disabled={pending} loading={openingPlan === "annual"} onClick={() => startCheckout("annual")}>
          Anual · {brl(ANNUAL_PRICE)}/ano
        </Button>
      </div>
    </Card>
  );
}
