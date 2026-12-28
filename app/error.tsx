"use client";

import { ErrorPanel, type ErrorPageProps } from "@/components/app/error-panel";
import { Logo } from "@/components/brand/logo";

/** Errors of the pages outside the app layout, such as the plan picker (/assinar). */
export default function RootError(props: ErrorPageProps) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-soft text-foreground">
      <header className="mx-auto flex h-20 w-full max-w-[1280px] items-center px-6">
        <Logo />
      </header>
      <main className="flex-1 px-6">
        <ErrorPanel {...props} />
      </main>
    </div>
  );
}
