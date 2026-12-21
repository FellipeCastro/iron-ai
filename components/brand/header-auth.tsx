import Link from "next/link";
import { Show, UserButton } from "@clerk/nextjs";
import { Suspense } from "react";
import { CtaBadges } from "@/components/landing/cta-badges";
import { ArrowRightIcon } from "@/components/landing/icons";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { DASHBOARD_URL } from "@/lib/routes";

export function HeaderAuth() {
  return (
    <div className="flex items-center gap-4">
      {/* On phones the landing footer has it: this header has no room left. */}
      <ThemeToggle className="max-sm:hidden" />
      <Suspense>
        <Show when="signed-out">
          <CtaBadges size="sm" />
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
