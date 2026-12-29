import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { CalendarDays, CalendarPlus, Flame, History, Layers, Timer, Trophy } from "lucide-react";
import { PencilIcon } from "@/components/app/icons";
import { BackLink, Badge, Card, CardTitle, DayBadge, EmptyState, Eyebrow, PageHeader, panelClass } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { getHistory, type CloseReason, type WorkoutSession } from "@/lib/data";
import { WEEKDAYS, formatDate, formatDuration, formatKcal, formatKg, formatNumber, formatTime, plural } from "@/lib/format";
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
      <BackLink href={ROUTINE_URL}>Treinos</BackLink>
      <PageHeader eyebrow="Histórico" icon={History} title="Seus treinos" />

      {sessions.length === 0 && (
        <EmptyState
          className="mt-6 sm:mt-8"
          icon={CalendarPlus}
          title="Nenhum treino registrado ainda"
          description="Mande sua primeira série pelo Telegram, como “supino 40 kg 10 reps”. O treino aparece aqui quando terminar."
          action={
            <Button variant="outline" asChild>
              <Link href={ROUTINE_URL}>Ver meus treinos</Link>
            </Button>
          }
        />
      )}

      {sessions.length > 0 && (
      <Card dark className="mt-6 sm:mt-8">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <CardTitle dark title="Frequência" subtitle="Últimas 12 semanas" icon={CalendarDays} />
          <dl className="grid w-full grid-cols-3 gap-3 sm:flex sm:w-auto sm:gap-8">
            {[
              ["Treinos", String(stats.total)],
              ["Por semana", formatNumber(stats.perWeek)],
              ["Tempo médio", `${stats.avgMinutes} min`],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>
                  <Eyebrow className="text-white/60 max-sm:text-[11px] max-sm:tracking-wide">{label}</Eyebrow>
                </dt>
                <dd className="mt-1 text-[22px] font-bold tracking-tight tabular-nums sm:text-[24px]">{value}</dd>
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
      )}

      {[...months].map(([month, list]) => (
        <section key={month} className="mt-10">
          <h2 className="mb-4 text-[18px] font-bold tracking-tight first-letter:uppercase">
            {month} <span className="font-normal text-subtle">
              · {list.length} {plural(list.length, "treino", "treinos")}
            </span>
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
      <AccordionTrigger className="items-center gap-3 px-4 py-4 text-base font-normal sm:gap-4 sm:px-6">
        <DayBadge letter={s.letter} className="self-start sm:self-center" />
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] leading-snug font-semibold">{s.title}</span>
          <span className="mt-0.5 block text-[14px] text-muted-foreground first-letter:uppercase">
            {formatDate(s.startedAt, timeZone, { weekday: "short", day: "2-digit", month: "short" })} · {formatTime(s.startedAt, timeZone)}
          </span>
          <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-strong tabular-nums [&_svg]:size-3.5 [&_svg]:text-subtle">
            <span className="inline-flex items-center gap-1">
              <Timer aria-hidden /> {formatDuration(s.startedAt, s.endedAt)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Layers aria-hidden /> {s.setCount} {plural(s.setCount, "série", "séries")}
            </span>
            {/* Phones: only in the open card, so this stays on one line. */}
            <span className="inline-flex items-center gap-1 max-sm:hidden">
              <Flame aria-hidden /> {formatKcal(s.calories)}
            </span>
          </span>
        </span>
        {s.prCount > 0 && (
          <Badge tone="record">
            <Trophy aria-hidden /> {s.prCount}
            <span className="max-sm:sr-only">{plural(s.prCount, "recorde", "recordes")}</span>
          </Badge>
        )}
      </AccordionTrigger>

      <AccordionContent className="border-t border-dashed px-4 pt-4 pb-5 text-base sm:px-6">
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
          <Button variant="outline" asChild className="px-4">
            <Link href={sessionUrl(s.id)} aria-label="Editar treino" title="Editar treino">
              <PencilIcon /> Editar
            </Link>
          </Button>
        </div>
      </AccordionContent>
    </AccordionItem>
  );
}
