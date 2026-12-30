import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { auth } from "@clerk/nextjs/server";
import { Trophy } from "lucide-react";
import { DeleteSession } from "@/components/app/delete-session";
import { EditDuration } from "@/components/app/edit-duration";
import { SessionEditor } from "@/components/app/session-editor";
import { Badge, PageHeader, StatTile } from "@/components/app/ui";
import { getCatalog, getSession } from "@/lib/data";
import { formatDate, formatDuration, formatKcal, formatTime, plural } from "@/lib/format";
import { HISTORY_URL } from "@/lib/routes";

export const metadata: Metadata = { title: "Editar treino" };

export default async function EditSessionPage({ params }: PageProps<"/history/[id]">) {
  await auth.protect();
  const { id } = await params;
  const [data, catalog] = await Promise.all([getSession(id), getCatalog()]);
  if (!data) notFound();

  const { session: s, timeZone } = data;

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

      <SessionEditor sessionId={s.id} exercises={s.exercises} catalog={catalog} />

      <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
        <DeleteSession sessionId={s.id} />
      </div>
    </>
  );
}
