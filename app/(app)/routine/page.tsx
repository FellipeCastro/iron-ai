import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { auth } from "@clerk/nextjs/server";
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
        title="Treinos"
        actions={
          <Button variant="outline" size="sm" asChild className="border-transparent bg-card shadow-panel dark:border-border">
            <Link href={HISTORY_URL}>
              <CalendarIcon /> Histórico
            </Link>
          </Button>
        }
      />
      <RoutineEditor initial={routine} catalog={catalog} />
    </>
  );
}
