import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { auth } from "@clerk/nextjs/server";
import { CalendarPlus, Flame, Layers, Timer, Trophy } from "lucide-react";
import { PencilIcon } from "@/components/app/icons";
import { Badge, Card, CardTitle, DayBadge, EmptyState, PageHeader, StatTile, panelClass } from "@/components/app/ui";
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
      <PageHeader back={{ href: ROUTINE_URL, label: "Treinos" }} title="Histórico" />

      {sessions.length === 0 && (
        <EmptyState
          className="mt-4 sm:mt-6"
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
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 sm:mt-6 sm:gap-4">
          <div className="grid gap-3 sm:gap-4">
            <div className="grid grid-cols-3 gap-2 sm:gap-3">
              <StatTile label={plural(stats.total, "Treino", "Treinos")} value={String(stats.total)} />
              <StatTile label="Por semana" value={formatNumber(stats.perWeek)} />
              <StatTile label="Tempo médio" value={`${stats.avgMinutes} min`} />
            </div>

            <Card>
              <CardTitle title="Frequência" subtitle="Últimas 12 semanas, com a letra do treino" />
              <div className="mt-3 overflow-x-auto">
                {/* Weeks stretch to fill the card, down to phone width. */}
                <div className="grid min-w-[240px] grid-flow-col grid-cols-[auto_repeat(12,minmax(0,1fr))] grid-rows-7 gap-1">
                  {WEEKDAYS.map((d) => (
                    <span key={d.iso} className="flex h-5 items-center pr-1.5 text-[11px] text-muted-foreground">
                      {d.short}
                    </span>
                  ))}
                  {weeks.flat().map((cell) => (
                    <span
                      key={cell.key}
                      title={`${formatDate(`${cell.key}T12:00:00Z`, "UTC", { weekday: "short", day: "2-digit", month: "short" })}${cell.letter ? ` · Treino ${cell.letter}` : ""}`}
                      className={cn(
                        "flex h-5 items-center justify-center rounded-md text-[10px] font-bold",
                        cell.future ? "border border-dashed border-line" : cell.letter ? "bg-activity text-white" : "bg-muted",
                      )}
                    >
                      {cell.letter}
                    </span>
                  ))}
                </div>
              </div>
            </Card>
          </div>

          <div className="mt-2 grid min-w-0 gap-5">
            {[...months].map(([month, list]) => (
              <section key={month}>
                <h2 className="mb-2.5 text-[16px] leading-5 font-bold first-letter:uppercase sm:text-[17px]">
                  {month}{" "}
                  <span className="text-[13px] font-normal text-muted-foreground">
                    · {list.length} {plural(list.length, "treino", "treinos")}
                  </span>
                </h2>
                <Accordion type="multiple" className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
                  {list.map((s) => (
                    <SessionCard key={s.id} session={s} timeZone={timeZone} />
                  ))}
                </Accordion>
              </section>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function SessionCard({ session: s, timeZone }: { session: WorkoutSession; timeZone: string }) {
  return (
    <AccordionItem value={s.id} className={cn(panelClass, "last:border-b")}>
      <AccordionTrigger className="items-center gap-3 rounded-card p-2.5 pr-3.5 text-base font-normal max-[22.4rem]:gap-2">
        <DayBadge letter={s.letter} size="lg" className="max-[22.4rem]:size-11" />
        <span className="min-w-0 flex-1">
          <span className="block text-[14px] leading-5 font-semibold">{s.title}</span>
          <span className="block text-[12px] leading-[18px] text-muted-foreground first-letter:uppercase">
            {formatDate(s.startedAt, timeZone, { weekday: "short", day: "2-digit", month: "short" })} · {formatTime(s.startedAt, timeZone)}
          </span>
          <span className="flex flex-wrap items-center gap-x-3 text-[12px] leading-[18px] text-muted-foreground tabular-nums max-[22.4rem]:[&_svg]:hidden [&_svg]:size-3">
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

      <AccordionContent className="px-3.5 pt-1 pb-3.5 text-base sm:px-4 sm:pb-4">
        <ul className="grid gap-3">
          {s.exercises.map((e) => (
            <li key={e.id} className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-4">
              <Link href={exerciseUrl(e.id)} className="flex items-center gap-2 text-[13px] font-medium hover:underline sm:w-[220px] sm:shrink-0">
                {e.name}
                {e.sets[0]?.isExtra && <Badge>extra</Badge>}
              </Link>
              <div className="flex flex-wrap gap-1.5">
                {e.sets.map((set) => (
                  <span
                    key={set.position}
                    title={set.corrected ? "Série corrigida pelo chat" : undefined}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[12px] leading-[18px] tabular-nums ${set.isPr ? "border-record/30 bg-record-bg font-semibold text-record-foreground" : "border-transparent bg-muted text-strong"}`}
                  >
                    {formatKg(set.weight)} × {set.reps}
                    {set.isPr && <Trophy className="size-3" aria-label="recorde" />}
                    {set.corrected && <span className="ml-1 text-subtle">✎</span>}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex items-center justify-between gap-3">
          <p className="text-[12px] leading-4 text-muted-foreground">
            {closeLabel[s.closeReason]} · calorias estimadas {formatKcal(s.calories)}
          </p>
          <Button variant="outline" size="sm" asChild>
            <Link href={sessionUrl(s.id)} aria-label="Editar treino" title="Editar treino">
              <PencilIcon /> Editar
            </Link>
          </Button>
        </div>
      </AccordionContent>
    </AccordionItem>
  );
}
