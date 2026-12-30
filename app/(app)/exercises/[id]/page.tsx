import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { ExerciseChart } from "@/components/app/exercise-chart";
import { LoadStep } from "@/components/app/load-step";
import { RecentWorkouts } from "@/components/app/recent-workouts";
import { PageHeader } from "@/components/app/ui";
import { getExerciseDetail } from "@/lib/data";
import { MUSCLE_LABEL, formatDate, formatLoad } from "@/lib/format";
import { EXERCISES_URL } from "@/lib/routes";

export const metadata: Metadata = { title: "Evolução" };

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

      <RecentWorkouts workouts={data.recent} timeZone={timeZone} />
    </>
  );
}
