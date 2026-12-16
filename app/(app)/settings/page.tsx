import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { Settings } from "lucide-react";
import { SettingsForm } from "@/components/app/settings-form";
import { PageHeader } from "@/components/app/ui";
import { getSettings } from "@/lib/data";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Configurações" };

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ checkout?: string }> }) {
  await auth.protect();
  const { checkout } = await searchParams;
  const settings = await getSettings();
  const linkedSince = settings.telegram.linkedAt
    ? formatDate(settings.telegram.linkedAt, settings.timezone, { day: "2-digit", month: "short", year: "numeric" })
    : null;

  return (
    <>
      <PageHeader eyebrow="Configurações" icon={Settings} title="Sua conta" />
      <div className="max-w-[860px]">
        <SettingsForm initial={settings} linkedSince={linkedSince} checkout={checkout} />
      </div>
    </>
  );
}
