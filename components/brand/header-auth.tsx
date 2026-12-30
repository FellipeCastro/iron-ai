import Link from "@/components/ui/link";
import { Show, UserButton } from "@clerk/nextjs";
import { Suspense } from "react";
import { AvatarSkeleton } from "@/components/app/page-skeleton";
import { CtaBadges } from "@/components/landing/cta-badges";
import { ArrowRightIcon } from "@/components/landing/icons";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DASHBOARD_URL, SIGN_IN_URL } from "@/lib/routes";

export function HeaderAuth() {
  return (
    <div className="flex items-center justify-end gap-4">
      <Suspense fallback={<Skeleton className="h-9 w-20 rounded-full sm:h-11 sm:w-40" aria-hidden />}>
        <Show when="signed-out">
          {/* Phones only fit one button: "Entrar" here, the trial is right below in the hero. */}
          <Button variant="outline" asChild className="h-9 px-4 text-[13px] sm:hidden">
            <Link href={SIGN_IN_URL}>Entrar</Link>
          </Button>
          <CtaBadges size="sm" signIn className="hidden flex-nowrap sm:flex" />
        </Show>
        <Show when="signed-in">
          <Link href={DASHBOARD_URL} className="inline-flex items-center gap-2 text-[14px] font-semibold hover:opacity-70">
            Abrir painel <ArrowRightIcon className="size-4" />
          </Link>
          <UserButton fallback={<AvatarSkeleton className="size-7" />} />
        </Show>
      </Suspense>
    </div>
  );
}
