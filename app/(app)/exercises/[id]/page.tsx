import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Fragment } from "react";
import { auth } from "@clerk/nextjs/server";
import { Trophy } from "lucide-react";
import { ExerciseChart } from "@/components/app/exercise-chart";
import { LoadStep } from "@/components/app/load-step";
import { Card, CardTitle, PageHeader } from "@/components/app/ui";
import { getExerciseDetail } from "@/lib/data";
import { MUSCLE_LABEL, formatDate, formatKg, formatLoad } from "@/lib/format";
import { EXERCISES_URL } from "@/lib/routes";

export const metadata: Metadata = { title: "Evolução" };

/** Sets in a row with the same load go together: "45 kg × 6, 7, 8 reps". */
function byWeight<T extends { weight: number }>(sets: T[]) {
  const groups: T[][] = [];
  for (const s of sets) {
    if (groups.at(-1)?.[0].weight === s.weight) groups.at(-1)!.push(s);
    else groups.push([s]);
  }
  return groups;
}

export default async function ExercisePage({ params }: PageProps<"/exercises/[id]">) {
  await auth.protect();
  const { id } = await params;
  const data = await getExerciseDetail(id);
  if (!data) notFound();

  const { exercise, summary, record, targets, timeZone } = data;
  const latest = data.points.at(-1)!;
  const current = { weight: latest.maxWeight, reps: latest.maxWeightReps };
  // Matching the record later does not move it: it belongs to the first workout that reached it.
  const recordDate = data.points.find((p) => p.maxWeight === record.weight && p.maxWeightReps === record.reps)?.date ?? record.date;
  // The current load is the best set of the workout, so its target is the highest one, not the one of the 1st set.
  const target = targets.toSorted((a, b) => b.weight - a.weight || b.reps - a.reps).at(0);

  return (
    <>
      <PageHeader back={{ href: EXERCISES_URL, label: "Evolução" }} title={exercise.name} subtitle={MUSCLE_LABEL[exercise.muscleGroup]} />

      <LoadStep current={current} target={target} record={record} />

      <ExerciseChart
        now={data.now}
        stagnant={summary.stagnant}
        // Out of the routine there is no target, and the record already has its own card.
        record={target && formatLoad(record.weight, record.reps)}
        points={data.points.map((p) => ({
          t: Date.parse(p.date),
          label: formatDate(p.date, timeZone),
          weight: p.maxWeight,
          reps: p.maxWeightReps,
          record: p.date === recordDate,
        }))}
      />

      <Card className="mt-3 sm:mt-4">
        <CardTitle title="Últimos treinos" />
        <ul className="mt-1.5 divide-y divide-divider">
          {data.recent.map((r) => (
            <li key={r.id} className="flex items-start gap-4 py-2.5 last:pb-0">
              <span className="w-14 shrink-0 text-[13px] leading-5 text-muted-foreground">{formatDate(r.date, timeZone)}</span>
              <ul className="flex min-w-0 flex-1 flex-wrap justify-end gap-x-4 gap-y-1">
                {byWeight(r.sets).map((group) => (
                  <li key={group[0].position} className="text-[13px] leading-5 tabular-nums">
                    {group[0].weight > 0 && <span className="font-semibold">{formatKg(group[0].weight)} × </span>}
                    {group.map((s, i) => (
                      <Fragment key={s.position}>
                        {i > 0 && ", "}
                        <span className={s.isPr ? "font-semibold whitespace-nowrap text-record-foreground" : undefined}>
                          {s.isPr && <Trophy className="mr-0.5 inline size-3.5 align-[-2px]" aria-label="recorde" />}
                          {s.reps}
                        </span>
                      </Fragment>
                    ))}{" "}
                    reps
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
