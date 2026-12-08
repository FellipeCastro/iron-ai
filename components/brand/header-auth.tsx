import Link from "next/link";
import { Show, UserButton } from "@clerk/nextjs";
import { Suspense } from "react";
import { CtaBadges } from "@/components/landing/cta-badges";
import { Button } from "@/components/ui/button";
import { ArrowRightIcon } from "@/components/landing/icons";
import { DASHBOARD_URL, SIGN_IN_URL } from "@/lib/routes";

export function HeaderAuth() {
  return (
    <div className="flex items-center gap-4">
      <Suspense>
        <Show when="signed-out">
          <Link href={SIGN_IN_URL} className="text-[16px] font-semibold hover:opacity-70 md:hidden">
            Entrar
          </Link>
          <CtaBadges size="sm" className="hidden md:flex" />
        </Show>
        <Show when="signed-in">
          <Button asChild className="h-10 px-5">
            <Link href={DASHBOARD_URL}>
              Abrir painel <ArrowRightIcon className="size-4" />
            </Link>
          </Button>
          <UserButton />
        </Show>
      </Suspense>
    </div>
  );
}
