import { FileText, ShieldCheck } from "lucide-react";
import Link from "@/components/ui/link";
import type { Billing, Settings } from "@/lib/data/types";
import { PRIVACY_URL, TERMS_URL } from "@/lib/routes";
import { BillingCard } from "./billing-card";
import { BillingRow } from "./billing-row";
import { DeleteAccountRow } from "./delete-account-row";
import { FeedbackRow } from "./feedback-button";
import { ProfileCard } from "./profile-card";
import { SettingsGroup, SettingsRow, settingsRowClass } from "./settings-list";
import { SignOutRow } from "./sign-out-row";
import { TelegramRow } from "./telegram-row";
import { ThemeRow } from "./theme-row";
import { TrainingSettings } from "./training-settings";

/** No access, or a charge that failed: plans, invoice and payment notices must be in sight, not behind a row. */
const needsPayment = (billing: Billing) => !billing.hasAccess || billing.status === "past_due";

export function SettingsForm({
  initial,
  linkedSince,
  checkout,
  verifyUrl,
}: {
  initial: Settings;
  linkedSince: string | null;
  checkout?: string;
  verifyUrl?: string;
}) {
  const { billing, telegram, timezone } = initial;
  const paymentDue = needsPayment(billing);

  return (
    <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-5 sm:mt-6 sm:gap-6">
      <ProfileCard />

      {paymentDue && <BillingCard billing={billing} checkout={checkout} verifyUrl={verifyUrl} />}

      <SettingsGroup title="Conta">
        {!paymentDue && <BillingRow billing={billing} timezone={timezone} />}
        <TelegramRow telegram={telegram} linkedSince={linkedSince} />
      </SettingsGroup>

      <TrainingSettings initial={initial} />

      <SettingsGroup title="Geral">
        <ThemeRow />
      </SettingsGroup>

      <SettingsGroup title="Suporte">
        <FeedbackRow />
        <Link href={PRIVACY_URL} className={settingsRowClass}>
          <SettingsRow icon={ShieldCheck} label="Política de privacidade" />
        </Link>
        <Link href={TERMS_URL} className={settingsRowClass}>
          <SettingsRow icon={FileText} label="Termos de serviço" />
        </Link>
      </SettingsGroup>

      <SettingsGroup title="Sair ou excluir a conta" hiddenTitle>
        <SignOutRow />
        <DeleteAccountRow />
      </SettingsGroup>
    </div>
  );
}
