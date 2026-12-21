import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { ArrowRightIcon } from "@/components/landing/icons";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { PRIVACY_URL, TERMS_URL } from "@/lib/routes";

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col bg-[linear-gradient(180deg,#ffffff_0px,#fffff6_600px,#f7fbf7_1600px,#f1f8fd_3000px)] dark:bg-background dark:bg-none text-foreground">
      <header className="mx-auto flex h-20 w-full max-w-[1180px] items-center justify-between px-4 sm:px-6">
        <Logo />
        <div className="flex items-center gap-2 sm:gap-3">
          <ThemeToggle />
          <Link href="/" className="inline-flex items-center gap-2 text-[15px] font-medium hover:opacity-70">
            Voltar ao site <ArrowRightIcon className="size-4" />
          </Link>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="bg-[#fefff0] dark:bg-soft">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-3 border-t border-[#e6e6dc] dark:border-border px-4 py-4 sm:px-6">
          <p className="text-[14px] text-strong">© Copyright 2026, Iron AI. Todos os direitos reservados</p>
          <nav className="flex items-center gap-5 text-[14px] text-strong">
            <Link href={TERMS_URL} className="hover:text-primary">
              Termos de serviço
            </Link>
            <Link href={PRIVACY_URL} className="hover:text-primary">
              Política de privacidade
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
