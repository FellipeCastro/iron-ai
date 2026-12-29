import type { Metadata } from "next";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { ListChecks } from "lucide-react";
import { RoutineEditor } from "@/components/app/routine-editor";
import { CalendarIcon } from "@/components/app/icons";
import { PageHeader } from "@/components/app/ui";
import { Button } from "@/components/ui/button";
import { getCatalog, getRoutine } from "@/lib/data";
import { HISTORY_URL } from "@/lib/routes";

export const metadata: Metadata = { title: "Treinos" };

export default async function RoutinePage() {
  await auth.protect();
  const [routine, catalog] = await Promise.all([getRoutine(), getCatalog()]);

  return (
    <>
      <PageHeader
        eyebrow="Treinos"
        icon={ListChecks}
        title="Seus treinos"
        actions={
          <Button variant="outline" asChild className="bg-card px-4 sm:px-5">
            <Link href={HISTORY_URL}>
              <CalendarIcon className="size-5" /> Histórico
            </Link>
          </Button>
        }
      />
      <RoutineEditor initial={routine} catalog={catalog} />
    </>
  );
}
