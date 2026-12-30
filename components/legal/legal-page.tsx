import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

// Building blocks for the legal pages (/termos, /privacidade), following the landing's visual language.

export type LegalSection = { id: string; title: string; content: React.ReactNode };

export function LegalPage({
  eyebrow,
  title,
  updatedAt,
  intro,
  sections,
}: {
  eyebrow: string;
  title: string;
  updatedAt: string;
  intro: React.ReactNode;
  sections: LegalSection[];
}) {
  return (
    <div className="mx-auto grid w-full max-w-[1180px] gap-10 px-4 pt-10 pb-24 sm:px-6 sm:pt-14 lg:grid-cols-[240px_1fr]">
      <div className="lg:col-span-2">
        <p className="text-[14px] font-medium tracking-[0.08em] text-brand uppercase">{eyebrow}</p>
        <h1 className="mt-2 text-[28px] leading-[34px] font-semibold tracking-[-0.01em] sm:text-[48px] sm:leading-[60px]">{title}</h1>
        <p className="mt-2 text-[13px] sm:text-[15px] text-muted-foreground">Última atualização: {updatedAt}</p>
      </div>

      {/* Table of contents */}
      <nav aria-label="Nesta página" className="hidden lg:block">
        <div className="sticky top-8 rounded-card bg-card p-6 shadow-card">
          <p className="text-[13px] font-semibold tracking-[0.06em] text-subtle uppercase">Nesta página</p>
          <ol className="mt-4 flex flex-col gap-2.5">
            {sections.map((s, i) => (
              <li key={s.id}>
                <Link href={`#${s.id}`} className="flex gap-2 text-[14px] leading-5 text-strong hover:text-primary">
                  <span className="text-faint tabular-nums">{i + 1}.</span>
                  {s.title}
                </Link>
              </li>
            ))}
          </ol>
        </div>
      </nav>

      <article className="min-w-0 rounded-card bg-card p-6 shadow-card sm:p-10">
        <div className="text-[14px] leading-6 sm:text-[16px] sm:leading-7 text-strong">{intro}</div>
        {sections.map((s, i) => (
          <section key={s.id} id={s.id} className="mt-10 scroll-mt-8 border-t border-hairline pt-8">
            <h2 className="text-[18px] leading-7 font-bold sm:text-[22px] sm:leading-8 text-foreground">
              {i + 1}. {s.title}
            </h2>
            <div className="mt-4 flex flex-col gap-3 text-[14px] leading-6 sm:gap-4 sm:text-[16px] sm:leading-7 text-strong">{s.content}</div>
          </section>
        ))}
      </article>
    </div>
  );
}

export function List({ children }: { children: React.ReactNode }) {
  return <ul className="flex list-disc flex-col gap-2 pl-6 marker:text-faint">{children}</ul>;
}

export function Strong({ children }: { children: React.ReactNode }) {
  return <strong className="font-semibold text-foreground">{children}</strong>;
}

/** Highlights text still to be confirmed before publication. */
export function Placeholder({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full bg-brand/10 px-1.5 py-0.5 font-medium text-brand">[{children}]</span>;
}

export function Callout({ children }: { children: React.ReactNode }) {
  return <div className="rounded-2xl bg-soft px-4 py-3 text-[14px] sm:px-5 sm:py-4 sm:text-[15px] leading-6 text-strong">{children}</div>;
}

export function DataTable({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-hairline">
      <Table className="min-w-[560px] text-[14px] leading-6">
        <TableHeader className="bg-soft [&_tr]:border-b-0">
          <TableRow className="hover:bg-transparent">
            {head.map((h) => (
              <TableHead key={h} className="h-auto px-4 py-3 font-semibold whitespace-normal">
                {h}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className="[&_tr:last-child]:border-t">
          {rows.map((row, i) => (
            <TableRow key={i} className="border-t border-b-0 border-hairline align-top hover:bg-transparent">
              {row.map((cell, j) => (
                <TableCell key={j} className="px-4 py-3 align-top whitespace-normal">
                  {cell}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
