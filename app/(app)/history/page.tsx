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
          className="mt-4 sm:mt-5"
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
      <Card dark className="mt-4 sm:mt-5">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <CardTitle dark title="Frequência" subtitle="Últimas 12 semanas" icon={CalendarDays} />
          <dl className="grid w-full grid-cols-3 gap-3 sm:flex sm:w-auto sm:gap-7">
            {[
              ["Treinos", String(stats.total)],
              ["Por semana", formatNumber(stats.perWeek)],
              ["Tempo médio", `${stats.avgMinutes} min`],
            ].map(([label, value]) => (
              <div key={label}>
                <dt>
                  <Eyebrow className="text-white/60">{label}</Eyebrow>
                </dt>
                <dd className="text-[18px] leading-6 font-bold tracking-tight tabular-nums sm:text-[20px]">{value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="mt-3 overflow-x-auto border-t border-dashed border-white/15 pt-3">
          {/* Weeks stretch to fill the card, down to phone width. */}
          <div className="grid min-w-[250px] grid-flow-col grid-cols-[auto_repeat(12,minmax(0,1fr))] grid-rows-7 gap-1">
            {WEEKDAYS.map((d) => (
              <span key={d.iso} className="flex h-5 items-center pr-2 text-[11px] sm:h-7 text-white/50">
                {d.short}
              </span>
            ))}
            {weeks.flat().map((cell) => (
              <span
                key={cell.key}
                title={`${formatDate(`${cell.key}T12:00:00Z`, "UTC", { weekday: "short", day: "2-digit", month: "short" })}${cell.letter ? ` · Treino ${cell.letter}` : ""}`}
                className={`flex h-5 items-center justify-center rounded-sm text-[10px] font-bold sm:h-7 sm:text-[11px] ${
                  cell.future ? "border border-dashed border-white/15" : cell.letter ? "bg-activity text-white" : "bg-white/10"
                }`}
              >
                {cell.letter}
              </span>
            ))}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-white/60">
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-activity" /> Treinou (letra do treino)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm bg-white/10" /> Sem treino
          </span>
        </div>
      </Card>
      )}

      {[...months].map(([month, list]) => (
        <section key={month} className="mt-5 sm:mt-6">
          <h2 className="mb-2 text-[16px] font-bold tracking-tight first-letter:uppercase">
            {month} <span className="font-normal text-subtle">
              · {list.length} {plural(list.length, "treino", "treinos")}
            </span>
          </h2>
          <Accordion type="multiple" className="grid gap-2">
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
      <AccordionTrigger className="items-center gap-3 px-3 py-2.5 text-base font-normal sm:px-4">
        <DayBadge letter={s.letter} className="self-start sm:self-center" />
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] leading-5 font-semibold">{s.title}</span>
          <span className="block text-[13px] leading-[18px] text-muted-foreground first-letter:uppercase">
            {formatDate(s.startedAt, timeZone, { weekday: "short", day: "2-digit", month: "short" })} · {formatTime(s.startedAt, timeZone)}
          </span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[12px] leading-[18px] text-strong tabular-nums [&_svg]:size-3 [&_svg]:text-subtle">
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

      <AccordionContent className="border-t border-dashed px-3 py-3 text-base sm:px-4">
        <ul className="grid gap-2.5">
          {s.exercises.map((e) => (
            <li key={e.id} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
              <Link href={exerciseUrl(e.id)} className="flex items-center gap-2 text-[14px] font-medium hover:underline sm:w-[280px] sm:shrink-0">
                {e.name}
                {e.sets[0]?.isExtra && <Badge>extra</Badge>}
              </Link>
              <div className="flex flex-wrap gap-1.5">
                {e.sets.map((set) => (
                  <span
                    key={set.position}
                    title={set.corrected ? "Série corrigida pelo chat" : undefined}
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[13px] tabular-nums ${set.isPr ? "border-record/30 bg-record-bg font-semibold text-record-foreground" : "border-transparent bg-muted text-strong"}`}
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
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-dashed pt-3">
          <p className="text-[12px] text-subtle">
            {closeLabel[s.closeReason]} · calorias estimadas {formatKcal(s.calories)}
          </p>
          <Button variant="outline" asChild>
            <Link href={sessionUrl(s.id)} aria-label="Editar treino" title="Editar treino">
              <PencilIcon /> Editar
            </Link>
          </Button>
        </div>
      </AccordionContent>
    </AccordionItem>
  );
}
