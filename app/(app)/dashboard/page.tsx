import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { CalendarCheck, ChartLine, Flame, History, LayoutDashboard, Sparkles, TrendingUp, TriangleAlert, Trophy } from "lucide-react";
import { Badge, Card, CardTitle, DayBadge, IconTile, StatTile } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { TelegramConnect } from "@/components/app/telegram-connect";
import { LineChart } from "@/components/charts/line-chart";
import { ArrowRightIcon, TelegramColorIcon } from "@/components/landing/icons";
import { getDashboard } from "@/lib/data";
import { formatCompact, formatDuration, formatKg, formatRelativeDay, formatSigned } from "@/lib/format";
import { HISTORY_URL, ROUTINE_URL, SETTINGS_URL, exerciseUrl } from "@/lib/routes";

export const metadata: Metadata = { title: "Painel" };

export default async function DashboardPage() {
  await auth.protect();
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
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="inline-flex items-center gap-1.5 text-[13px] font-semibold tracking-wider text-brand uppercase">
            <LayoutDashboard className="size-3.5" aria-hidden />
            Painel
          </p>
          <h1 className="mt-3 text-[28px] leading-[1.15] font-bold tracking-tight sm:mt-4 sm:text-[40px]">Visão geral</h1>
        </div>
        {telegram.connected ? (
          <Link
            href={botUrl ?? SETTINGS_URL}
            {...(botUrl ? { target: "_blank", rel: "noreferrer" } : {})}
            className="inline-flex w-full items-center gap-2 rounded-md border bg-card px-4 py-2 text-[14px] font-medium shadow-xs transition-colors hover:border-line hover:bg-muted sm:w-auto"
          >
            <TelegramColorIcon className="size-5 shrink-0" />
            <span className="min-w-0 truncate">
              Telegram conectado
              {telegram.username?.startsWith("@") ? ` · ${telegram.username}` : ""}
              <span className="text-muted-foreground max-sm:hidden"> — abrir conversa</span>
            </span>
            <ArrowRightIcon className="ml-auto size-4 shrink-0 sm:ml-0" />
          </Link>
        ) : (
          <TelegramConnect />
        )}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        {/* Next workout */}
        {!nextDay ? (
          <section className="rounded-lg border border-surface-dark bg-surface-dark p-6 text-white shadow-panel sm:p-8 lg:col-span-2">
            <p className="text-[12px] font-semibold tracking-wider text-white/60 uppercase">Primeiro passo</p>
            <h2 className="mt-2 text-[24px] font-semibold">Monte seus treinos</h2>
            <p className="mt-3 max-w-[520px] text-[15px] text-white/70">
              Escolha os treinos do rodízio (A, B, C…) e os exercícios de cada um. Você também pode mandar seus treinos direto no Telegram.
            </p>
            <Button variant="inverse" className="mt-6" asChild>
              <Link href={ROUTINE_URL}>
                Montar treinos <ArrowRightIcon className="size-4" />
              </Link>
            </Button>
          </section>
        ) : (
          <section className="rounded-lg border border-surface-dark bg-surface-dark p-6 text-white shadow-panel sm:p-8 lg:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-4">
                <span className="flex size-14 items-center justify-center rounded-lg bg-white text-[24px] font-bold text-surface-dark">{nextDay.letter}</span>
                <div>
                  <p className="text-[12px] font-semibold tracking-wider text-white/60 uppercase">
                    {data.isTrainingDay ? (
                      <span className="inline-flex items-center gap-1.5 text-brand">
                        <span className="size-1.5 rounded-full bg-brand" aria-hidden />
                        Treino de hoje
                      </span>
                    ) : (
                      "Próximo treino · hoje é descanso"
                    )}
                  </p>
                  <h2 className="text-[24px] font-semibold">{nextDay.title}</h2>
                </div>
              </div>
              <p className="text-[14px] text-white/70">
                {nextDay.exercises.length} exercícios · {totalSets} séries
                {data.isTrainingDay && data.reminderTime && (
                  <span className="block text-right text-white/50 max-sm:text-left">Lembrete no Telegram às {data.reminderTime}</span>
                )}
              </p>
            </div>

            <ul className="mt-6 grid gap-2">
              {nextDay.exercises.map((e) => {
                const target = e.targets[0];
                return (
                  <li key={e.id}>
                    <Link
                      href={exerciseUrl(e.id)}
                      className="flex flex-col gap-1 rounded-md border border-white/10 bg-white/5 px-4 py-3 transition-colors hover:border-white/20 hover:bg-white/10 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                    >
                      <span className="min-w-0 text-[15px] font-medium sm:truncate">{e.name}</span>
                      <span className="shrink-0 text-[14px] text-white/70">
                        {e.plannedSets}× ·{" "}
                        {target ? (
                          <>
                            meta{" "}
                            <span className="font-semibold text-white">
                              {formatKg(target.weight)} × {target.reps}
                            </span>
                          </>
                        ) : (
                          "meta a definir"
                        )}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-dashed border-white/15 pt-5">
              <div className="flex items-center gap-3">
                <div className="flex gap-1.5" aria-hidden>
                  {Array.from({ length: Math.max(week.planned, week.done) }, (_, i) => (
                    <span key={i} className={`h-2 w-8 rounded-full ${i < week.done ? "bg-brand" : "bg-white/15"}`} />
                  ))}
                </div>
                <span className="text-[14px] text-white/80">
                  Esta semana: {week.done} de {week.planned} treinos
                </span>
              </div>
              <Link href={ROUTINE_URL} className="inline-flex items-center gap-2 text-[14px] font-semibold hover:opacity-80">
                Ver treinos <ArrowRightIcon className="size-4" />
              </Link>
            </div>
          </section>
        )}

        <div className="grid gap-6">
          {/* Last workout */}
          <Card>
            <CardTitle
              title="Último treino"
              icon={History}
              action={
                <Link href={HISTORY_URL} className="pt-0.5 text-[14px] font-semibold text-muted-foreground hover:text-foreground">
                  Histórico
                </Link>
              }
            />
            {lastSession ? (
              <div className="mt-5 flex items-center gap-4 border-t border-dashed pt-5">
                <DayBadge letter={lastSession.letter} />
                <div className="min-w-0">
                  <p className="truncate text-[16px] font-semibold">{lastSession.title}</p>
                  <p className="text-[14px] text-muted-foreground">
                    {formatRelativeDay(lastSession.startedAt, now, data.timeZone)} · {formatDuration(lastSession.startedAt, lastSession.endedAt)} ·{" "}
                    {lastSession.setCount} séries
                  </p>
                </div>
                {lastSession.prCount > 0 && (
                  <span className="ml-auto">
                    <Badge tone="brand">
                      <Trophy aria-hidden /> {lastSession.prCount}
                    </Badge>
                  </span>
                )}
              </div>
            ) : (
              <p className="mt-5 border-t border-dashed pt-5 text-[14px] text-muted-foreground">Nenhum treino registrado ainda.</p>
            )}
          </Card>

          <Card>
            <CardTitle title="Destaques" subtitle="Recordes recentes e pontos de atenção" icon={Sparkles} />
            <ul className="mt-5 grid gap-1 border-t border-dashed pt-4">
              {data.recentPrs.map((pr) => (
                <li key={pr.id}>
                  <Link href={exerciseUrl(pr.id)} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2 transition-colors hover:bg-muted">
                    <IconTile icon={Trophy} tone="brand" />
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-semibold">{pr.name}</span>
                      <span className="text-[13px] text-muted-foreground">
                        {formatKg(pr.weight)} × {pr.reps} · {formatRelativeDay(pr.date, now, data.timeZone)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
              {data.stagnant.map((e) => (
                <li key={e.id}>
                  <Link href={exerciseUrl(e.id)} className="-mx-2 flex items-center gap-3 rounded-md px-2 py-2 transition-colors hover:bg-muted">
                    <IconTile icon={TriangleAlert} tone="warn" />
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-semibold">{e.name}</span>
                      <span className="text-[13px] text-danger">Sem progresso nos últimos 3 treinos</span>
                    </span>
                  </Link>
                </li>
              ))}
              {data.recentPrs.length === 0 && data.stagnant.length === 0 && (
                <li className="text-[14px] text-muted-foreground">Seus recordes aparecem aqui conforme você treina.</li>
              )}
            </ul>
          </Card>
        </div>
      </div>

      {/* Stats */}
      <div className="mt-6 grid gap-6 sm:grid-cols-3">
        <StatTile
          label="Treinos neste mês"
          icon={CalendarCheck}
          value={String(stats.sessionsThisMonth)}
          hint={`${stats.sessionsPrevMonth} no mês passado`}
          delta={monthDelta !== 0 ? { text: formatSigned(monthDelta), good: monthDelta > 0 } : undefined}
        />
        <StatTile
          label="Calorias em 7 dias"
          icon={Flame}
          value={`~${formatCompact(Math.round(stats.calories7d))} kcal`}
          hint="vs. 7 dias anteriores"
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
          value={String(stats.loadUps30d)}
          hint={`de ${stats.trackedExercises} exercícios dos treinos`}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card dark className="lg:col-span-3">
          <CardTitle
            dark
            title="Calorias por semana"
            subtitle="Estimativa das calorias gastas nos treinos. O último ponto é a semana atual."
            icon={ChartLine}
          />
          <div className="mt-6">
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
  );
}
