import type { Metadata } from "next";
import { UserButton } from "@clerk/nextjs";
import { Suspense } from "react";
import { AppNav, BottomNav } from "@/components/app/app-nav";
import { AvatarSkeleton } from "@/components/app/page-skeleton";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-app text-foreground">
      {/* Only from `lg` up: below it the bottom nav takes over, and profile and theme are in Configurações (ProfileCard, ThemeRow, SignOutRow). */}
      <header className="sticky top-0 z-30 hidden bg-app-top/80 pt-[env(safe-area-inset-top)] backdrop-blur-xl backdrop-saturate-150 lg:block">
        <div className="mx-auto grid h-18 max-w-[1184px] grid-cols-[1fr_auto_1fr] items-center gap-6 px-8">
          <Logo />
          <AppNav />
          <div className="flex items-center justify-end gap-3">
            <ThemeToggle />
            <Suspense fallback={<AvatarSkeleton />}>
              <UserButton fallback={<AvatarSkeleton />} />
            </Suspense>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1184px] flex-1 px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(var(--bottom-nav-height)+1.5rem)] sm:px-6 sm:pt-[calc(env(safe-area-inset-top)+2rem)] lg:px-8 lg:pt-8 lg:pb-20">{children}</main>
      <BottomNav />
    </div>
  );
}
