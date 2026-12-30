import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Logo } from "@/components/brand/logo";
import { NotFoundTheme } from "@/components/theme/not-found-theme";
import { Button } from "@/components/ui/button";
import { NOT_FOUND_MARKER } from "@/lib/theme";

export const metadata: Metadata = { title: "Página não encontrada", robots: { index: false, follow: true } };

/** pt-BR 404 for unknown URLs: points visitors (and crawlers) back to the landing page sections. */
export default function NotFound() {
  return (
    <div
      {...{ [NOT_FOUND_MARKER]: "" }}
      className="flex min-h-dvh flex-1 flex-col bg-[linear-gradient(180deg,#ffffff_0px,#fffff6_600px,#f7fbf7_1400px)] dark:bg-background dark:bg-none text-foreground"
    >
      <NotFoundTheme />
      <header className="mx-auto flex h-16 sm:h-20 w-full max-w-[1180px] items-center justify-between px-4 sm:px-6">
        <Logo />
      </header>
      <main className="mx-auto flex w-full max-w-[560px] flex-1 items-center px-4 pb-24">
        <div className="w-full rounded-card bg-card p-5 shadow-card sm:p-10">
          <p className="text-xs font-semibold tracking-[0.14em] text-brand uppercase">Erro 404</p>
          <h1 className="mt-2 text-[22px] leading-7 font-bold tracking-tight sm:text-3xl">Página não encontrada</h1>
          <p className="mt-2 text-[14px] leading-relaxed sm:text-[15px] text-muted-foreground">
            O endereço pode ter mudado ou não existe mais. Veja como o Iron AI registra seus treinos pelo chat.
          </p>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/">Voltar ao início</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/#precos">Ver preços</Link>
            </Button>
            <Button variant="ghost" asChild>
              <Link href="/#faq">Perguntas frequentes</Link>
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
