import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { CalendarDays, History, Trophy } from "lucide-react";
import { ChevronLeftIcon, PencilIcon } from "@/components/app/icons";
import { Badge, Card, CardTitle, DayBadge, Eyebrow, PageHeader, panelClass } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { getHistory, type CloseReason, type WorkoutSession } from "@/lib/data";
import { WEEKDAYS, formatDate, formatDuration, formatKcal, formatKg, formatNumber, formatTime } from "@/lib/format";
import { ROUTINE_URL, exerciseUrl, sessionUrl } from "@/lib/routes";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Histórico" };

const closeLabel: Record<CloseReason, string> = {
  user: "Encerrado por você",
  complete: "Todos os exercícios concluídos",
  inactive: "Encerrado após 90 min sem registros",
};

export default async function HistoryPage() {
  await auth.protect();
  const { timeZone, sessions, weeks, stats } = await getHistory();

  const months = new Map<string, WorkoutSession[]>();
  for (const s of sessions) {
    const label = formatDate(s.startedAt, timeZone, { month: "long", year: "numeric" });
    months.set(label, [...(months.get(label) ?? []), s]);
  }

  return (
    <>
      <Link href={ROUTINE_URL} className="mb-6 inline-flex items-center gap-1 text-[14px] font-medium text-muted-foreground hover:text-foreground">
        <ChevronLeftIcon className="size-4" /> Treinos
      </Link>
      <PageHeader eyebrow="Histórico" icon={History} title="Seus treinos" />

      <Card dark className="mt-8">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <CardTitle dark title="Frequência" subtitle="Últimas 12 semanas" icon={CalendarDays} />
          <dl className="flex flex-wrap gap-8">
            {[
              ["Treinos", String(stats.total)],
              ["Por semana", formatNumber(stats.perWeek)],
              ["Duração média", `${stats.avgMinutes} min`],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>
                  <Eyebrow className="text-white/60">{label}</Eyebrow>
                </dt>
                <dd className="mt-1 text-[24px] font-bold tracking-tight">{value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="mt-6 overflow-x-auto border-t border-dashed border-white/15 pt-6 pb-1">
          {/* Weeks stretch to fill the card, down to phone width. */}
          <div className="grid min-w-[300px] grid-flow-col grid-cols-[auto_repeat(12,minmax(0,1fr))] grid-rows-7 gap-1 sm:gap-1.5">
            {WEEKDAYS.map((d) => (
              <span key={d.iso} className="flex h-6 items-center pr-2 text-[11px] sm:h-9 sm:text-[12px] text-white/50">
                {d.short}
              </span>
            ))}
            {weeks.flat().map((cell) => (
              <span
                key={cell.key}
                title={`${formatDate(`${cell.key}T12:00:00Z`, "UTC", { weekday: "short", day: "2-digit", month: "short" })}${cell.letter ? ` · Treino ${cell.letter}` : ""}`}
                className={`flex h-6 items-center justify-center rounded-sm text-[10px] font-bold sm:h-9 sm:rounded-md sm:text-[12px] ${
                  cell.future ? "border border-dashed border-white/15" : cell.letter ? "bg-activity text-white" : "bg-white/10"
                }`}
              >
                {cell.letter}
              </span>
            ))}
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px] text-white/60">
          <span className="flex items-center gap-2">
            <span className="size-3 rounded-sm bg-activity" /> Treinou (letra do treino)
          </span>
          <span className="flex items-center gap-2">
            <span className="size-3 rounded-sm bg-white/10" /> Sem treino
          </span>
        </div>
      </Card>

      {sessions.length === 0 && (
        <Card className="mt-6 text-center text-[15px] text-muted-foreground">Nenhum treino ainda. Registre sua primeira série pelo Telegram.</Card>
      )}

      {[...months].map(([month, list]) => (
        <section key={month} className="mt-10">
          <h2 className="mb-4 text-[18px] font-bold tracking-tight capitalize">
            {month} <span className="font-normal text-subtle">· {list.length} treinos</span>
          </h2>
          <Accordion type="multiple" className="grid gap-3">
            {list.map((s) => (
              <SessionCard key={s.id} session={s} timeZone={timeZone} />
            ))}
          </Accordion>
        </section>
      ))}
    </>
  );
}

function SessionCard({ session: s, timeZone }: { session: WorkoutSession; timeZone: string }) {
  return (
    <AccordionItem value={s.id} className={cn(panelClass, "last:border-b")}>
      <AccordionTrigger className="flex-wrap items-center gap-4 px-5 py-4 text-base font-normal sm:px-6">
        <DayBadge letter={s.letter} />
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold">{s.title}</span>
          <span className="block text-[14px] text-muted-foreground capitalize">
            {formatDate(s.startedAt, timeZone, { weekday: "short", day: "2-digit", month: "short" })} · {formatTime(s.startedAt, timeZone)}
          </span>
        </span>
        <span className="order-last flex basis-full flex-wrap items-center gap-2 sm:order-none sm:basis-auto">
          <Badge>{formatDuration(s.startedAt, s.endedAt)}</Badge>
          <Badge>{s.setCount} séries</Badge>
          <Badge>{formatKcal(s.calories)}</Badge>
          {s.prCount > 0 && (
            <Badge tone="record">
              <Trophy aria-hidden /> {s.prCount} {s.prCount === 1 ? "recorde" : "recordes"}
            </Badge>
          )}
        </span>
      </AccordionTrigger>

      <AccordionContent className="border-t border-dashed px-5 pt-4 pb-5 text-base sm:px-6">
        <ul className="grid gap-3">
          {s.exercises.map((e) => (
            <li key={e.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
              <Link href={exerciseUrl(e.id)} className="flex items-center gap-2 text-[15px] font-medium hover:underline sm:w-[280px] sm:shrink-0">
                {e.name}
                {e.sets[0]?.isExtra && <Badge>extra</Badge>}
              </Link>
              <div className="flex flex-wrap gap-2">
                {e.sets.map((set) => (
                  <span
                    key={set.position}
                    title={set.corrected ? "Série corrigida pelo chat" : undefined}
                    className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[13px] tabular-nums ${set.isPr ? "border-record/30 bg-record-bg font-semibold text-record-foreground" : "border-transparent bg-muted text-strong"}`}
                  >
                    {formatKg(set.weight)} × {set.reps}
                    {set.isPr && <Trophy className="size-3.5" aria-label="recorde" />}
                    {set.corrected && <span className="ml-1 text-subtle">✎</span>}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-dashed pt-4">
          <p className="text-[13px] text-subtle">
            {closeLabel[s.closeReason]} · calorias estimadas {formatKcal(s.calories)}
          </p>
          <Button variant="outline" size="compact" asChild>
            <Link href={sessionUrl(s.id)} aria-label="Editar treino" title="Editar treino">
              <PencilIcon /> Editar
            </Link>
          </Button>
        </div>
      </AccordionContent>
    </AccordionItem>
  );
}
