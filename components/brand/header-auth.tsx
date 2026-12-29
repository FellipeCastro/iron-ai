import Link from "next/link";
import { Show, UserButton } from "@clerk/nextjs";
import { Suspense } from "react";
import { CtaBadges } from "@/components/landing/cta-badges";
import { ArrowRightIcon } from "@/components/landing/icons";
import { Button } from "@/components/ui/button";
import { DASHBOARD_URL, SIGN_IN_URL } from "@/lib/routes";

export function HeaderAuth() {
  return (
    <div className="flex items-center gap-4">
      <Suspense>
        <Show when="signed-out">
          {/* Phones only fit one button: "Entrar" here, the trial is right below in the hero. */}
          <Button variant="outline" asChild className="h-10 px-5 font-semibold sm:hidden">
            <Link href={SIGN_IN_URL}>Entrar</Link>
          </Button>
          <CtaBadges size="sm" signIn className="hidden sm:flex" />
        </Show>
        <Show when="signed-in">
          <Link href={DASHBOARD_URL} className="inline-flex items-center gap-2 text-[15px] font-semibold hover:opacity-70">
            Abrir painel <ArrowRightIcon className="size-4" />
          </Link>
          <UserButton />
        </Show>
      </Suspense>
    </div>
  );
}
