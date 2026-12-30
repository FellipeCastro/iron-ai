import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { Trophy } from "lucide-react";
import { EditDuration } from "@/components/app/edit-duration";
import { EditSetRow } from "@/components/app/edit-set-row";
import { AddExercise, AddSet, DeleteExercise, DeleteSession } from "@/components/app/session-edit-tools";
import { Badge, Card, PageHeader, StatTile } from "@/components/app/ui";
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
      <PageHeader
        back={{ href: HISTORY_URL, label: "Histórico" }}
        title={s.title}
        subtitle={`Treino ${s.letter} · ${formatDate(s.startedAt, timeZone, { weekday: "short", day: "2-digit", month: "short" })} · ${formatTime(s.startedAt, timeZone)}`}
      />

      <div className="mt-4 grid grid-cols-3 gap-2 sm:mt-6 sm:gap-4">
        <StatTile label="Duração" value={formatDuration(s.startedAt, s.endedAt)} />
        <StatTile label={plural(s.setCount, "Série", "Séries")} value={String(s.setCount)} />
        <StatTile label="kcal" value={formatKcal(s.calories).replace(" kcal", "")} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        {s.prCount > 0 && (
          <Badge tone="record">
            <Trophy aria-hidden /> {s.prCount} {s.prCount === 1 ? "recorde" : "recordes"}
          </Badge>
        )}
        <div className="ml-auto">
          <EditDuration sessionId={s.id} minutes={Math.max(1, Math.round((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 60_000))} />
        </div>
      </div>

      <div className="mt-3 sm:mt-4">
        <AddExercise sessionId={s.id} catalog={addable} />
      </div>

      <div className="mt-3 grid grid-cols-[minmax(0,1fr)] gap-3 sm:mt-4 sm:gap-4">
        {s.exercises.map((e) => (
          <Card key={e.id} className="p-3.5 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <Link href={exerciseUrl(e.id)} className="inline-flex items-center gap-2 py-2 text-[15px] leading-5 font-bold hover:underline sm:text-[16px]">
                {e.name}
                {e.sets[0]?.isExtra && <Badge>extra</Badge>}
              </Link>
              <DeleteExercise sessionId={s.id} exercise={e} />
            </div>
            <div className="mt-1 grid gap-2">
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

      <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
        <DeleteSession sessionId={s.id} />
      </div>
    </>
  );
}
