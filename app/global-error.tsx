"use client";

import * as Sentry from "@sentry/nextjs";
import Link from "next/link";
import { useEffect, useLayoutEffect } from "react";
import { applyTheme } from "@/components/theme/use-theme";
import { Button } from "@/components/ui/button";
import "./globals.css";

// Root error boundary: replaces the root layout, so it renders its own <html>/<body>.
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  // This <html> replaces the root layout's, which held the theme class.
  useLayoutEffect(applyTheme, []);

  return (
    <html lang="pt-BR" className="h-full antialiased" suppressHydrationWarning>
      <body className="flex min-h-full flex-col bg-[linear-gradient(180deg,#ffffff_0px,#fffff6_600px,#f7fbf7_1400px)] dark:bg-background dark:bg-none font-sans text-foreground">
        <main className="mx-auto flex w-full max-w-[560px] flex-1 items-center px-4 py-24">
          <div className="w-full rounded-card bg-card p-8 shadow-card sm:p-10">
            <p className="text-xs font-semibold tracking-[0.14em] text-brand uppercase">Erro inesperado</p>
            <h1 className="mt-3 text-3xl font-semibold tracking-tight">Algo deu errado por aqui</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
              Já fomos avisados e vamos investigar. Tente novamente em instantes.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button onClick={reset}>Tentar novamente</Button>
              <Button variant="outline" asChild>
                <Link href="/">Voltar ao início</Link>
              </Button>
            </div>
          </div>
        </main>
      </body>
    </html>
  );
}
