import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { CalendarCheck, ChartLine, Flame, History, LayoutDashboard, Sparkles, TrendingUp, TriangleAlert, Trophy } from "lucide-react";
import { Badge, Card, CardTitle, DayBadge, EmptyState, IconTile, PageHeader, StatTile } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { TelegramCard } from "@/components/app/telegram-card";
import { LineChart } from "@/components/charts/line-chart";
import { ArrowRightIcon, TelegramColorIcon } from "@/components/landing/icons";
import { getDashboard } from "@/lib/data";
import { formatDuration, formatKcal, formatKg, formatRelativeDay, formatSigned, plural } from "@/lib/format";
import { HISTORY_URL, ROUTINE_URL, SETTINGS_URL, exerciseUrl } from "@/lib/routes";

export const metadata: Metadata = { title: "Painel" };

export default async function DashboardPage() {
  const { userId } = await auth.protect();
  const data = await getDashboard();
  const now = new Date(data.now);
  const { nextDay, stats, week, lastSession, telegram } = data;
  const totalSets = nextDay?.exercises.reduce((sum, e) => sum + e.plannedSets, 0) ?? 0;
  const caloriesDelta = stats.caloriesPrev7d ? Math.round(((stats.calories7d - stats.caloriesPrev7d) / stats.caloriesPrev7d) * 100) : null;
  const botUsername = process.env.TELEGRAM_BOT_USERNAME?.replace(/^@/, "");
  const botUrl = botUsername ? `https://t.me/${botUsername}` : null;
  const monthDelta = stats.sessionsThisMonth - stats.sessionsPrevMonth;

  return (
    <>
      {/* Header: page name, title and the Telegram shortcut. The day status lives in the next-workout card. */}
      <PageHeader
        eyebrow="Painel"
        icon={LayoutDashboard}
        title="Visão geral"
        actions={
          telegram.connected && (
            <Button variant="outline" asChild className="bg-card">
              <Link href={botUrl ?? SETTINGS_URL} {...(botUrl ? { target: "_blank", rel: "noreferrer" } : {})}>
                <TelegramColorIcon className="size-5" />
                <span className="max-w-[240px] truncate">
                  Abrir Telegram
                  {telegram.username?.startsWith("@") ? <span className="max-sm:hidden"> · {telegram.username}</span> : ""}
                </span>
                <ArrowRightIcon className="size-4" />
              </Link>
            </Button>
          )
        }
      />
      {!telegram.connected && (
        <div className="mt-4 sm:mt-5">
          <TelegramCard telegram={telegram} autoGenerateFor={userId} />
        </div>
      )}

      <div className="mt-3 grid gap-3 sm:mt-4 sm:gap-4 lg:grid-cols-3">
        {/* Next workout */}
        {!nextDay ? (
          <section className="rounded-lg border border-surface-dark bg-surface-dark p-4 text-white shadow-panel sm:p-5 lg:col-span-2">
            <p className="text-[12px] font-medium text-white/60">Primeiro passo</p>
            <h2 className="mt-0.5 text-[20px] font-semibold">Monte seus treinos</h2>
            <p className="mt-1.5 max-w-[520px] text-[14px] text-white/70">
              Escolha os treinos do rodízio (A, B, C…) e os exercícios de cada um. Você também pode mandar seus treinos direto no Telegram.
            </p>
            <Button variant="inverse" className="mt-4" asChild>
              <Link href={ROUTINE_URL}>
                Montar treinos <ArrowRightIcon className="size-4" />
              </Link>
            </Button>
          </section>
        ) : (
          // Flex column: on lg the card is as tall as the right column, so the week footer is pinned to the bottom.
          <section className="flex flex-col rounded-lg border border-surface-dark bg-surface-dark p-4 text-white shadow-panel sm:p-5 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <div className="flex min-w-0 items-center gap-3">
                <DayBadge dark size="lg" letter={nextDay.letter} />
                <div className="min-w-0">
                  <p className="text-[12px] leading-4 font-medium text-white/60">
                    {data.isTrainingDay ? (
                      <span className="inline-flex items-center gap-1.5 text-brand">
                        <span className="size-1.5 rounded-full bg-brand" aria-hidden />
                        Treino de hoje
                      </span>
                    ) : (
                      "Próximo treino"
                    )}
                  </p>
                  <h2 className="text-[18px] leading-6 sm:text-[20px] font-semibold text-balance">{nextDay.title}</h2>
                </div>
              </div>
              <p className="text-[13px] text-white/70">
                {!data.isTrainingDay && "Hoje é descanso · "}
                {nextDay.exercises.length} {plural(nextDay.exercises.length, "exercício", "exercícios")} · {totalSets} {plural(totalSets, "série", "séries")}
              </p>
            </div>

            {/* Rows grow up to a limit, so a short workout fills the card next to the right column on lg. */}
            <ul className="my-3 flex flex-1 flex-col gap-1.5">
              {nextDay.exercises.length === 0 && (
                <li className="rounded-md border border-dashed border-white/15 px-4 py-6 text-center text-[14px] text-white/60">
                  Este treino ainda não tem exercícios.
                </li>
              )}
              {nextDay.exercises.map((e, i) => {
                const target = e.targets[0];
                return (
                  <li key={e.id} className="flex max-h-20 flex-auto">
                    <Link
                      href={exerciseUrl(e.id)}
                      className="flex w-full items-center gap-3 rounded-md border border-white/10 bg-white/5 px-3 py-2 transition-colors outline-none hover:border-white/20 hover:bg-white/10 focus-visible:ring-[3px] focus-visible:ring-white/40 active:bg-white/10"
                    >
                      <span className="flex size-6 shrink-0 items-center justify-center rounded-md bg-white/10 text-[12px] font-semibold text-white/70" aria-hidden>
                        {i + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-[14px] leading-[18px] font-medium">{e.name}</span>
                        <span className="block text-[12px] leading-4 text-white/60">
                          {e.plannedSets} {plural(e.plannedSets, "série", "séries")}
                        </span>
                      </span>
                      <span className="shrink-0 text-right">
                        <span className="block text-[12px] leading-4 text-white/60">Meta</span>
                        {target ? (
                          <span className="block text-[14px] leading-[18px] font-semibold tabular-nums">
                            {formatKg(target.weight)} × {target.reps}
                          </span>
                        ) : (
                          <span className="block text-[13px] leading-[18px] text-white/60">a definir</span>
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>

            <div className="mt-auto flex flex-wrap items-center justify-between gap-x-4 border-t border-dashed border-white/15 pt-1.5 -mb-2">
              <div className="flex items-center gap-2">
                <div className="flex gap-1" aria-hidden>
                  {Array.from({ length: Math.max(week.planned, week.done) }, (_, i) => (
                    <span key={i} className={`h-1.5 w-4 rounded-full sm:w-7 ${i < week.done ? "bg-activity" : "bg-white/15"}`} />
                  ))}
                </div>
                <span className="text-[13px] text-white/80">
                  Esta semana: {week.done} de {week.planned}<span className="max-sm:sr-only"> treinos</span>
                </span>
              </div>
              <Link href={ROUTINE_URL} className="-mx-2 inline-flex h-10 items-center gap-1.5 rounded-md px-2 text-[13px] font-semibold outline-none hover:opacity-80 focus-visible:ring-[3px] focus-visible:ring-white/40">
                Ver treinos <ArrowRightIcon className="size-4" />
              </Link>
            </div>
          </section>
        )}

        <div className="grid gap-3 sm:gap-4">
          {/* Last workout */}
          <Card>
            <CardTitle
              title="Último treino"
              icon={History}
              action={
                <Link href={HISTORY_URL} className="-my-1 -mr-2 inline-flex h-10 items-center rounded-md px-2 text-[13px] font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
                  Histórico
                </Link>
              }
            />
            {lastSession ? (
              <div className="mt-3 flex items-center gap-3 border-t border-dashed pt-3">
                <DayBadge letter={lastSession.letter} />
                <div className="min-w-0">
                  <p className="truncate text-[14px] leading-5 font-semibold">{lastSession.title}</p>
                  <p className="text-[13px] leading-[18px] text-muted-foreground">
                    {formatRelativeDay(lastSession.startedAt, now, data.timeZone)} · {formatDuration(lastSession.startedAt, lastSession.endedAt)} ·{" "}
                    {lastSession.setCount} séries
                  </p>
                </div>
                {lastSession.prCount > 0 && (
                  <span className="ml-auto">
                    <Badge tone="record">
                      <Trophy aria-hidden /> {lastSession.prCount}
                    </Badge>
                  </span>
                )}
              </div>
            ) : (
              <p className="mt-3 border-t border-dashed pt-3 text-[13px] text-muted-foreground">Seu último treino aparece aqui assim que você registrar o primeiro.</p>
            )}
          </Card>

          <Card>
            <CardTitle title="Destaques" subtitle="Recordes e alertas" icon={Sparkles} />
            <ul className="mt-3 -mb-1.5 grid border-t border-dashed pt-1.5">
              {data.recentPrs.map((pr) => (
                <li key={pr.id}>
                  <Link href={exerciseUrl(pr.id)} className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors hover:bg-muted">
                    <IconTile icon={Trophy} tone="record" size="sm" />
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] leading-[18px] font-semibold">{pr.name}</span>
                      <span className="block text-[12px] leading-4 text-muted-foreground">
                        {formatKg(pr.weight)} × {pr.reps} · {formatRelativeDay(pr.date, now, data.timeZone)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
              {data.stagnant.map((e) => (
                <li key={e.id}>
                  <Link href={exerciseUrl(e.id)} className="-mx-2 flex items-center gap-2.5 rounded-md px-2 py-1.5 transition-colors hover:bg-muted">
                    <IconTile icon={TriangleAlert} tone="warn" size="sm" />
                    <span className="min-w-0">
                      <span className="block truncate text-[14px] leading-[18px] font-semibold">{e.name}</span>
                      <span className="block text-[12px] leading-4 text-danger">Sem progresso nos últimos 3 treinos</span>
                    </span>
                  </Link>
                </li>
              ))}
              {data.recentPrs.length === 0 && data.stagnant.length === 0 && (
                <li className="py-1.5 text-[13px] text-muted-foreground">Seus recordes aparecem aqui conforme você treina.</li>
              )}
            </ul>
          </Card>
        </div>
      </div>

      {!lastSession && (
        <EmptyState
          className="mt-3 sm:mt-4"
          icon={ChartLine}
          title="Sua evolução começa no primeiro treino"
          description="Treinos do mês, calorias e aumentos de carga aparecem aqui depois que você registrar suas séries no Telegram."
        />
      )}

      {/* Stats */}
      {lastSession && (
      <>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:mt-4 sm:grid-cols-3 sm:gap-4">
        <StatTile
          label="Treinos neste mês"
          icon={CalendarCheck}
          value={String(stats.sessionsThisMonth)}
          hint={`${stats.sessionsPrevMonth} no mês anterior`}
          delta={monthDelta !== 0 ? { text: formatSigned(monthDelta), good: monthDelta > 0 } : undefined}
        />
        <StatTile
          label="Calorias em 7 dias"
          icon={Flame}
          value={formatKcal(stats.calories7d, { compact: true })}
          hint="vs. 7 dias antes"
          delta={
            caloriesDelta !== null
              ? {
                  text: formatSigned(caloriesDelta, "%"),
                  good: caloriesDelta === 0 ? null : caloriesDelta > 0,
                }
              : undefined
          }
        />
        <StatTile
          label="Cargas aumentadas em 30 dias"
          icon={TrendingUp}
          tone="good"
          className="max-sm:col-span-2"
          value={String(stats.loadUps30d)}
          hint={`de ${stats.trackedExercises} exercícios`}
        />
      </div>

      <div className="mt-3 grid sm:mt-4 lg:grid-cols-3">
        <Card dark className="lg:col-span-3">
          <CardTitle
            dark
            title="Calorias por semana"
            subtitle="Estimativa por semana"
            icon={ChartLine}
          />
          <div className="mt-3">
            <LineChart
              label="Calorias estimadas por semana nas últimas 8 semanas"
              unit="kcal"
              dots
              dark
              points={data.weeklyCalories.map((w) => ({
                label: w.label,
                value: w.value,
                detail: w.detail,
              }))}
            />
          </div>
        </Card>
      </div>
      </>
      )}
    </>
  );
}
