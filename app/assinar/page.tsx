import type { Metadata } from "next";
import { UserButton } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PlanPicker } from "@/components/app/plan-picker";
import { Logo } from "@/components/brand/logo";
import { markOutage } from "@/lib/db-errors";
import { DASHBOARD_URL } from "@/lib/routes";
import { userHasAccess } from "@/lib/services/access";
import { ensureUserOrLeave, trialOffered } from "@/lib/data/load";
import { TRIAL_DAYS } from "@/lib/pricing";

export const metadata: Metadata = { title: "Escolha seu plano", robots: { index: false, follow: false } };

// Where sign-in/sign-up land and where the dashboard sends users without a subscription. Users who already
// have access skip it; everyone else picks a plan and continues to Stripe Checkout.
export default function SubscribePage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  return (
    <div className="flex min-h-dvh flex-col bg-soft text-foreground">
      <header className="mx-auto flex h-20 w-full max-w-[1280px] items-center justify-between px-6">
        <Logo />
        <div className="flex items-center gap-3">
          <Suspense fallback={<span className="size-9 rounded-full bg-secondary" />}>
            <UserButton />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[880px] flex-1 px-6 pt-8 pb-20 sm:pt-14">
        <h1 className="text-center text-[32px] leading-tight font-bold tracking-tight sm:text-[44px]">Escolha seu plano</h1>
        <Suspense fallback={<div className="mb-10" />}>
          <Plans searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}

async function Plans({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { userId, redirectToSignIn } = await auth();
  if (!userId) return redirectToSignIn();
  const user = await ensureUserOrLeave(userId);
  if (await markOutage(() => userHasAccess(user.id))) redirect(DASHBOARD_URL);

  // The pricing cards on the landing page preselect the plan the visitor clicked.
  const { plan } = await searchParams;

  const trial = await markOutage(() => trialOffered(user));

  return (
    <>
      <p className="mt-3 mb-10 text-center text-[16px] text-muted-foreground">
        {trial ? `Teste grátis por ${TRIAL_DAYS} dias em qualquer plano.` : "Todos os recursos liberados nos dois planos."}
      </p>
      <PlanPicker initial={plan === "monthly" ? "monthly" : "annual"} trial={trial} />
    </>
  );
}
