"use client";

import { useClerk } from "@clerk/nextjs";
import * as Sentry from "@sentry/nextjs";
import { LogOut } from "lucide-react";
import { Suspense, useState } from "react";
import { toast } from "sonner";
import { SettingsRow, settingsRowClass } from "./settings-list";

const row = (loading = false) => <SettingsRow icon={LogOut} label="Sair" loading={loading} />;

/** If Clerk fails on the server, the fallback keeps the page rendering. */
export function SignOutRow() {
  return (
    <Suspense
      fallback={
        <button type="button" className={settingsRowClass} disabled>
          {row()}
        </button>
      }
    >
      <SignOut />
    </Suspense>
  );
}

function SignOut() {
  const { signOut } = useClerk();
  const [leaving, setLeaving] = useState(false);

  async function leave() {
    setLeaving(true);
    try {
      await signOut({ redirectUrl: "/" });
    } catch (err) {
      Sentry.captureException(err);
      toast.error("Não foi possível sair. Tente de novo.");
      setLeaving(false);
    }
  }

  return (
    <button type="button" className={settingsRowClass} disabled={leaving} aria-busy={leaving || undefined} onClick={leave}>
      {row(leaving)}
    </button>
  );
}
