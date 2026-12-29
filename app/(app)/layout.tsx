import type { Metadata } from "next";
import { UserButton } from "@clerk/nextjs";
import { Suspense } from "react";
import { AppNav, BottomNav } from "@/components/app/app-nav";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-soft text-foreground">
      {/* Only from `lg` up: below it the bottom nav takes over, and profile and theme are in Configurações (AccountCard). */}
      <header className="sticky top-0 z-30 hidden border-b border-border bg-background/80 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:block">
        <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-6 px-6">
          <Logo />
          <AppNav />
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Suspense fallback={<span className="size-9 rounded-full bg-secondary" />}>
              <UserButton />
            </Suspense>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pt-[calc(env(safe-area-inset-top)+1rem)] pb-[calc(var(--bottom-nav-height)+1.5rem)] sm:px-6 sm:pt-[calc(env(safe-area-inset-top)+1.5rem)] lg:pt-8 lg:pb-16">{children}</main>
      <BottomNav />
    </div>
  );
}
