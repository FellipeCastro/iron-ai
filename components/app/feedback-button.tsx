"use client";

import * as Sentry from "@sentry/nextjs";
import { MessageSquare } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { SettingsRow, settingsRowClass } from "./settings-list";

/** Opens the Sentry feedback form (configured in instrumentation-client.ts). Disabled when Sentry is off. */
export function FeedbackRow() {
  const ref = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    // Read on the client only: the integration does not exist during server rendering.
    const feedback = Sentry.getFeedback();
    if (!feedback || !ref.current) return;
    const unsubscribe = feedback.attachTo(ref.current, { tags: { page: "settings" } });
    setReady(true);
    return unsubscribe;
  }, []);

  return (
    <button ref={ref} type="button" className={settingsRowClass} disabled={!ready}>
      <SettingsRow icon={MessageSquare} label="Enviar feedback" />
    </button>
  );
}
