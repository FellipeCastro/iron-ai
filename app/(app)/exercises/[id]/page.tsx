import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { Dumbbell, Gauge, History, Target, TriangleAlert, Trophy } from "lucide-react";
import { ExerciseChart } from "@/components/app/exercise-chart";
import { ChevronLeftIcon } from "@/components/app/icons";
import { Badge, Card, CardTitle, PageHeader, StatTile } from "@/components/app/ui";
import { getExerciseDetail } from "@/lib/data";
import { MUSCLE_LABEL, formatDate, formatKg, formatLoad, formatSigned } from "@/lib/format";
import { EXERCISES_URL } from "@/lib/routes";

export const metadata: Metadata = { title: "Evolução" };

const REP_RANGE = [6, 7, 8, 9, 10, 11, 12];

export default async function ExercisePage({ params }: PageProps<"/exercises/[id]">) {
  await auth.protect();
  const { id } = await params;
  const data = await getExerciseDetail(id);
  if (!data) notFound();

  const { exercise, summary, record, targets, timeZone } = data;

  return (
    <>
      <Link href={EXERCISES_URL} className="mb-6 inline-flex items-center gap-1 text-[14px] font-medium text-muted-foreground hover:text-foreground">
        <ChevronLeftIcon className="size-4" /> Evolução
      </Link>
      <PageHeader
        eyebrow={MUSCLE_LABEL[exercise.muscleGroup]}
        icon={Dumbbell}
        title={exercise.name}
        actions={
          summary.stagnant ? (
            <Badge tone="warn">
              <TriangleAlert aria-hidden /> Sem progresso nos últimos 3 treinos
            </Badge>
          ) : undefined
        }
      />

      <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile dark
          label="Carga atual"
          icon={Dumbbell}
          value={formatKg(summary.currentWeight)}
          delta={summary.weightChange30d > 0 ? { text: formatSigned(summary.weightChange30d, " kg"), good: true } : undefined}
          hint={summary.weightChange30d > 0 ? "em 30 dias" : "igual há 30 dias"}
        />
        <StatTile dark label="Recorde" icon={Trophy} tone="record" value={formatLoad(record.weight, record.reps)} hint={`em ${formatDate(record.date, timeZone)}`} />
        <StatTile dark label="1RM estimado" icon={Gauge} value={formatKg(data.bestE1rm)} hint="melhor série" />
        <StatTile dark
          label="Próxima meta"
          icon={Target}
          value={targets[0] ? formatLoad(targets[0].weight, targets[0].reps) : "—"}
          hint={targets[0] ? "na 1ª série" : "fora dos treinos"}
        />
      </div>

      <div className="mt-6">
        <ExerciseChart
          now={data.now}
          points={data.points.map((p) => ({
            t: Date.parse(p.date),
            label: formatDate(p.date, timeZone),
            maxWeight: p.maxWeight,
            maxWeightReps: p.maxWeightReps,
            bestE1rm: p.bestE1rm,
            calories: p.calories,
            isPr: p.isPr,
          }))}
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {targets.length > 0 && (
          <Card>
            <CardTitle title="Metas por série" subtitle="6 a 12 reps, depois sobe a carga" icon={Target} />
            <ul className="mt-5 grid gap-4 border-t border-dashed pt-5">
              {targets.map((t) => (
                <li key={t.position} className="flex items-center gap-4">
                  <span className="w-8 text-[14px] font-semibold text-subtle">S{t.position}</span>
                  <span className="w-[140px] shrink-0 sm:w-[170px] text-[16px] font-semibold tabular-nums">
                    {formatLoad(t.weight, t.reps)}
                  </span>
                  <div className="flex flex-1 gap-1" aria-label={`${t.reps} de 12 repetições`}>
                    {REP_RANGE.map((r) => (
                      <span key={r} className={`h-2 flex-1 rounded-full ${r <= t.reps ? "bg-brand" : "bg-muted"}`} />
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Card className={targets.length ? "" : "lg:col-span-2"}>
          <CardTitle title="Últimos treinos" icon={History} />
          <ul className="mt-5 grid gap-3 border-t border-dashed pt-5">
            {data.recent.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
                <span className="w-[90px] shrink-0 text-[14px] text-muted-foreground capitalize">
                  {formatDate(r.date, timeZone, { weekday: "short", day: "2-digit", month: "short" })}
                </span>
                <div className="flex flex-wrap gap-2">
                  {r.sets.map((s) => (
                    <span
                      key={s.position}
                      className={`inline-flex items-center gap-1 rounded-md border px-2.5 py-1 text-[13px] tabular-nums ${s.isPr ? "border-record/30 bg-record-bg font-semibold text-record-foreground" : "border-transparent bg-muted text-strong"}`}
                    >
                      {formatLoad(s.weight, s.reps)}
                      {s.isPr && <Trophy className="size-3.5" aria-label="recorde" />}
                    </span>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
