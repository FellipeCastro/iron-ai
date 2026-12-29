import type { Metadata } from "next";
import { auth } from "@clerk/nextjs/server";
import { Settings } from "lucide-react";
import { SettingsForm } from "@/components/app/settings-form";
import { PageHeader } from "@/components/app/ui";
import { checkoutReturnUrl, checkoutSessionId } from "@/lib/checkout-return";
import { getSettings } from "@/lib/data";
import { formatDate } from "@/lib/format";

export const metadata: Metadata = { title: "Configurações" };

type SearchParams = Promise<{ checkout?: string; session_id?: string | string[] }>;

export default async function SettingsPage({ searchParams }: { searchParams: SearchParams }) {
  await auth.protect();
  const { checkout, session_id } = await searchParams;
  const sessionId = checkout === "unverified" ? checkoutSessionId(session_id) : null;
  const settings = await getSettings();
  const linkedSince = settings.telegram.linkedAt
    ? formatDate(settings.telegram.linkedAt, settings.timezone, { day: "2-digit", month: "short", year: "numeric" })
    : null;

  return (
    <>
      <PageHeader eyebrow="Configurações" icon={Settings} title="Sua conta" />
      <div className="max-w-[860px]">
        <SettingsForm initial={settings} linkedSince={linkedSince} checkout={checkout} verifyUrl={sessionId ? checkoutReturnUrl(sessionId) : undefined} />
      </div>
    </>
  );
}
