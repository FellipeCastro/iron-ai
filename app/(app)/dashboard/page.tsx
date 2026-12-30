import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { auth } from "@clerk/nextjs/server";
import { BicepsFlexed, ChartLine, Dumbbell, Flame, Layers, Timer, TriangleAlert, Trophy } from "lucide-react";
import { CaloriesCard } from "@/components/app/calories-card";
import { Ring } from "@/components/app/ring";
import { TelegramCard } from "@/components/app/telegram-card";
import { Card, CardTitle, DayBadge, EmptyState, IconTile, PageHeader, panelClass, panelDarkClass, panelHoverClass } from "@/components/app/ui";
import { Logo } from "@/components/brand/logo";
import { WeekStrip } from "@/components/app/week-strip";
import { ArrowRightIcon, TelegramColorIcon } from "@/components/landing/icons";
import { Button } from "@/components/ui/button";
import { getDashboard, type WorkoutSession } from "@/lib/data";
import type { ProgressPeriod } from "@/lib/engine/progress";
import { MUSCLE_LABEL, formatDuration, formatKcal, formatRelativeDay, plural } from "@/lib/format";
import { HISTORY_URL, ROUTINE_URL, SETTINGS_URL, exerciseUrl, sessionUrl } from "@/lib/routes";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Painel" };

/** Rows under "Atenção", counting the muscle group left behind. */
const MAX_ALERTS = 3;

const focusRing = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";

export default async function DashboardPage() {
  const { userId } = await auth.protect();
  const data = await getDashboard();
  const now = new Date(data.now);
  const { nextDay, week, recentSessions, telegram, neglected } = data;
  const { streak } = data.progress;
  const trained = recentSessions.length > 0;
  const trainedToday = week.days.some((d) => d.today && d.done);
  // Only what the chart draws goes to the browser.
  const chart = (p: ProgressPeriod) => {
    const { buckets, calories } = data.progress.periods[p];
    return { buckets, calories };
  };
  const stagnant = data.stagnant.slice(0, MAX_ALERTS - (neglected ? 1 : 0));
  const botUsername = process.env.TELEGRAM_BOT_USERNAME?.replace(/^@/, "");
  const botUrl = botUsername ? `https://t.me/${botUsername}` : null;

  const telegramCard = !telegram.connected && <TelegramCard telegram={telegram} autoGenerateFor={userId} />;

  return (
    <>
      <PageHeader
        // Phones have no top header, so the logo takes the place of the title.
        title={
          <>
            <Logo className="lg:hidden" />
            <span className="max-lg:sr-only">Visão geral</span>
          </>
        }
        actions={
          <>
            {streak > 0 && (
              <span
                className="inline-flex h-9 items-center gap-1 rounded-full bg-card px-3 text-[14px] font-bold tabular-nums shadow-panel dark:border sm:h-11 sm:px-4"
                title="Semanas seguidas treinando"
              >
                <Flame className="size-4 text-brand" aria-hidden />
                {streak}
                <span className="font-medium max-sm:sr-only"> {plural(streak, "semana seguida", "semanas seguidas")}</span>
              </span>
            )}
            {telegram.connected && (
              <Button variant="outline" asChild className="border-transparent bg-card shadow-panel max-sm:h-9 max-sm:gap-1.5 max-sm:pr-3.5 max-sm:pl-2.5 max-sm:text-[13px] dark:border-border">
                <Link href={botUrl ?? SETTINGS_URL} {...(botUrl ? { target: "_blank", rel: "noreferrer" } : {})}>
                  <TelegramColorIcon className="size-5" />
                  <span>
                    Abrir<span className="max-sm:sr-only"> Telegram</span>
                  </span>
                </Link>
              </Button>
            )}
          </>
        }
      />

      <WeekStrip days={week.days} started={trained} />

      {/* Before the first workout, connecting the chat is the next step; after it, the card waits at the end. */}
      {!trained && telegramCard && <div className="mt-4 sm:mt-6">{telegramCard}</div>}

      <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 sm:mt-6 sm:gap-4">
        <div className="flex min-w-0 flex-col gap-3 sm:gap-4">
          {trained && (
            <div className="grid grid-cols-2 gap-3 sm:gap-4">
              <Card className="flex flex-col p-4 sm:p-5">
                <Metric label={week.planned > 0 ? "Treinos na semana" : plural(week.done, "Treino na semana", "Treinos na semana")}>
                  {week.done}
                  {week.planned > 0 && <span className="text-[13px] leading-none font-semibold text-muted-foreground sm:text-[16px]"> /{week.planned}</span>}
                </Metric>
                <Ring
                  icon={Dumbbell}
                  progress={week.planned > 0 ? week.done / week.planned : Math.min(1, week.done)}
                  label={week.planned > 0 ? `${week.done} de ${week.planned} treinos feitos` : `${week.done} treinos feitos`}
                  className="mx-auto mt-3 size-22 sm:size-24"
                />
              </Card>
              <Card className="flex flex-col p-4 sm:p-5">
                <Metric label="kcal na semana">{formatKcal(week.calories).replace(" kcal", "")}</Metric>
                {week.muscles.length > 0 ? (
                  <ul className="mt-3 grid gap-2.5 sm:gap-3" aria-label="Músculos mais treinados na semana">
                    {week.muscles.slice(0, 2).map((m) => (
                      <li key={m.group} className="flex items-center gap-2.5">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground sm:size-9" aria-hidden>
                          <BicepsFlexed className="size-4" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-[12px] leading-4 text-muted-foreground sm:text-[13px]">{MUSCLE_LABEL[m.group]}</span>
                          <span className="block text-[13px] leading-[18px] font-bold tabular-nums sm:text-[14px]">
                            {m.sets} {plural(m.sets, "série", "séries")}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-3 text-[12px] leading-4 text-muted-foreground">Os músculos treinados na semana aparecem aqui.</p>
                )}
              </Card>
            </div>
          )}

          {nextDay ? (
            <Link href={ROUTINE_URL} className={cn(panelClass, panelDarkClass, "group flex items-center gap-3 p-3 pr-4 sm:gap-4 sm:p-4 sm:pr-5", focusRing)}>
              <DayBadge dark size="lg" letter={nextDay.letter} />
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] leading-4 text-white/60">
                  {data.isTrainingDay && !trainedToday ? <span className="font-semibold text-brand">Treino de hoje</span> : "Próximo treino"}
                </span>
                <span className="line-clamp-2 text-[16px] leading-[22px] font-bold sm:text-[18px] sm:leading-6">{nextDay.title}</span>
                <span className="block text-[12px] leading-4 text-white/60">
                  {nextDay.exercises.length > 0
                    ? `${nextDay.exercises.length} ${plural(nextDay.exercises.length, "exercício", "exercícios")}`
                    : "Ainda sem exercícios"}
                </span>
              </span>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-white text-surface-dark transition-transform group-hover:translate-x-0.5" aria-hidden>
                <ArrowRightIcon className="size-4" />
              </span>
            </Link>
          ) : (
            <Card dark>
              <h2 className="text-[18px] leading-6 font-bold sm:text-[20px]">Monte seus treinos</h2>
              <p className="mt-1 max-w-[520px] text-[13px] leading-5 text-white/70">Escolha os treinos do rodízio (A, B, C…) e os exercícios de cada um.</p>
              <Button variant="inverse" className="mt-4" asChild>
                <Link href={ROUTINE_URL}>
                  Montar treinos <ArrowRightIcon className="size-4" />
                </Link>
              </Button>
            </Card>
          )}
        </div>

        {trained && (
          <section aria-labelledby="recent-title" className="mt-2 min-w-0">
            <div className="flex h-10 items-center justify-between gap-4">
              <h2 id="recent-title" className="text-[16px] leading-5 font-bold sm:text-[17px]">
                Treinos recentes
              </h2>
              <Link href={HISTORY_URL} className={cn("-mr-2 inline-flex h-10 items-center rounded-full px-2 text-[13px] font-medium text-muted-foreground hover:text-foreground", focusRing)}>
                Ver todos
              </Link>
            </div>
            <ul className="mt-1 grid grid-cols-[minmax(0,1fr)] gap-2.5">
              {recentSessions.map((s) => (
                <li key={s.id}>
                  <RecentWorkout session={s} when={formatRelativeDay(s.startedAt, now, data.timeZone)} />
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      {!trained && (
        <EmptyState
          className="mt-3 sm:mt-4"
          icon={ChartLine}
          title="Sua evolução começa no primeiro treino"
          description="Os treinos recentes, as calorias e os músculos treinados aparecem aqui depois que você registrar suas séries no Telegram."
        />
      )}

      {trained && (
        <CaloriesCard className="mt-3 sm:mt-4" periods={{ week: chart("week"), month: chart("month"), quarter: chart("quarter"), year: chart("year") }} />
      )}

      {trained && (neglected || stagnant.length > 0) && (
        <Card className="mt-3 sm:mt-4">
          <CardTitle title="Atenção" />
          <ul className="mt-2 -mb-2 grid grid-cols-[minmax(0,1fr)]">
            {neglected && <Alert href={ROUTINE_URL} name={MUSCLE_LABEL[neglected.group]} text={`${neglected.days} dias sem treinar`} />}
            {stagnant.map((e) => (
              <Alert key={e.id} href={exerciseUrl(e.id)} name={e.name} text="Sem progresso há 3 treinos" />
            ))}
          </ul>
        </Card>
      )}

      {trained && telegramCard && <div className="mt-3 sm:mt-4">{telegramCard}</div>}
    </>
  );
}

function Metric({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[20px] leading-7 font-bold tracking-tight tabular-nums sm:text-[26px] sm:leading-8">{children}</p>
      <p className="text-[12px] leading-4 text-muted-foreground max-[22.4rem]:text-[11px] sm:text-[13px]">{label}</p>
    </div>
  );
}

function RecentWorkout({ session: s, when }: { session: WorkoutSession; when: string }) {
  return (
    <Link href={sessionUrl(s.id)} className={cn(panelClass, panelHoverClass, "flex items-center gap-3 p-2.5 pr-3.5", focusRing)}>
      <span className="flex size-15 shrink-0 items-center justify-center rounded-2xl bg-muted text-[20px] font-bold max-[22.4rem]:size-12" aria-label={`Treino ${s.letter}`}>
        {s.letter}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center justify-between gap-2">
          <span className="truncate text-[14px] leading-5 font-medium">{s.title}</span>
          <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] leading-4 text-muted-foreground">{when}</span>
        </span>
        <span className="flex items-center gap-1 text-[14px] leading-5 font-bold tabular-nums">
          <Flame className="size-3.5" aria-hidden /> {formatKcal(s.calories)}
        </span>
        <span className="flex items-center gap-x-3 text-[12px] leading-[18px] text-muted-foreground tabular-nums [&_svg]:size-3">
          <span className="inline-flex items-center gap-1">
            <Layers aria-hidden /> {s.setCount} {plural(s.setCount, "série", "séries")}
          </span>
          <span className="inline-flex items-center gap-1">
            <Timer aria-hidden /> {formatDuration(s.startedAt, s.endedAt)}
          </span>
          {s.prCount > 0 && (
            <span className="inline-flex items-center gap-1 font-semibold text-record-foreground">
              <Trophy aria-hidden /> {s.prCount}
              <span className="sr-only"> {plural(s.prCount, "recorde", "recordes")}</span>
            </span>
          )}
        </span>
      </span>
    </Link>
  );
}

function Alert({ href, name, text }: { href: string; name: string; text: string }) {
  return (
    <li>
      <Link href={href} className={cn("-mx-2 flex items-center gap-3 rounded-2xl px-2 py-2 transition-colors hover:bg-muted", focusRing)}>
        <IconTile icon={TriangleAlert} tone="warn" size="sm" />
        <span className="min-w-0">
          <span className="block truncate text-[14px] leading-5 font-semibold">{name}</span>
          <span className="block text-[12px] leading-4 text-muted-foreground">{text}</span>
        </span>
      </Link>
    </li>
  );
}
