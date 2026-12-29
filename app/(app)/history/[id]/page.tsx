import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { Trophy } from "lucide-react";
import { EditDuration } from "@/components/app/edit-duration";
import { EditSetRow } from "@/components/app/edit-set-row";
import { AddExercise, AddSet, DeleteExercise, DeleteSession } from "@/components/app/session-edit-tools";
import { BackLink, Badge, Card, DayBadge } from "@/components/app/ui";
import { getCatalog, getSession } from "@/lib/data";
import { formatDate, formatDuration, formatKcal, formatTime, plural } from "@/lib/format";
import { HISTORY_URL, exerciseUrl } from "@/lib/routes";

export const metadata: Metadata = { title: "Editar treino" };

export default async function EditSessionPage({ params }: PageProps<"/history/[id]">) {
  await auth.protect();
  const { id } = await params;
  const [data, catalog] = await Promise.all([getSession(id), getCatalog()]);
  if (!data) notFound();

  const { session: s, timeZone } = data;
  const present = new Set(s.exercises.map((e) => e.id));
  const addable = catalog.filter((e) => !present.has(e.id));

  return (
    <>
      <BackLink href={HISTORY_URL}>Histórico</BackLink>

      <div className="flex items-center gap-3">
        <DayBadge letter={s.letter} size="lg" />
        <div className="min-w-0">
          <h1 className="text-[22px] leading-tight font-bold tracking-tight text-balance sm:text-[28px]">{s.title}</h1>
          <p className="text-[13px] text-muted-foreground first-letter:uppercase">
            {formatDate(s.startedAt, timeZone, { weekday: "long", day: "2-digit", month: "long" })} · {formatTime(s.startedAt, timeZone)}
          </p>
        </div>
      </div>

      <Card dark className="mt-4 p-3 sm:mt-5 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge dark>{formatDuration(s.startedAt, s.endedAt)}</Badge>
            <Badge dark>
              {s.setCount} {plural(s.setCount, "série", "séries")}
            </Badge>
            <Badge dark>{formatKcal(s.calories)}</Badge>
            {s.prCount > 0 && (
              <Badge dark tone="record">
                <Trophy aria-hidden /> {s.prCount} {s.prCount === 1 ? "recorde" : "recordes"}
              </Badge>
            )}
          </div>
          <EditDuration sessionId={s.id} minutes={Math.max(1, Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 60_000))} />
        </div>
      </Card>

      <div className="mt-3 sm:mt-4">
        <AddExercise sessionId={s.id} catalog={addable} />
      </div>

      <div className="mt-3 grid gap-3 sm:mt-4 sm:gap-4">
        {s.exercises.map((e) => (
          <Card key={e.id} className="p-3 sm:p-4">
            <div className="flex items-center justify-between gap-3">
              <Link href={exerciseUrl(e.id)} className="inline-flex items-center gap-2 py-2 text-[15px] font-semibold hover:underline">
                {e.name}
                {e.sets[0]?.isExtra && <Badge>extra</Badge>}
              </Link>
              <DeleteExercise sessionId={s.id} exercise={e} />
            </div>
            <div className="mt-2 grid gap-2 border-t border-dashed pt-3">
              {e.sets.map((set) => (
                <EditSetRow key={`${set.id}:${set.weight}:${set.reps}`} setId={set.id} position={set.position} weight={set.weight} reps={set.reps} isPr={set.isPr} />
              ))}
            </div>
            <div className="mt-3">
              <AddSet sessionId={s.id} exercise={e} last={e.sets.at(-1) ?? { weight: 0, reps: 0 }} />
            </div>
          </Card>
        ))}
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-end gap-3">
        <DeleteSession sessionId={s.id} />
      </div>
    </>
  );
}
