import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { TrendingUp } from "lucide-react";
import { ExerciseList } from "@/components/app/exercise-list";
import { PageHeader } from "@/components/app/ui";
import { getExerciseSummaries } from "@/lib/data";

export const metadata: Metadata = { title: "Evolução" };

export default async function ExercisesPage() {
  await auth.protect();
  const { exercises, timeZone } = await getExerciseSummaries();

  return (
    <>
      <PageHeader
        eyebrow="Evolução"
        icon={TrendingUp}
        title="Seus exercícios"
      />

      <ExerciseList exercises={exercises} timeZone={timeZone} />
    </>
  );
}
