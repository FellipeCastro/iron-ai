"use client";

import * as Sentry from "@sentry/nextjs";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

/** Opens the Sentry feedback form (configured in instrumentation-client.ts). Disabled when Sentry is off. */
export function FeedbackButton() {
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
    <Button ref={ref} variant="outline" size="sm" disabled={!ready}>
      {/* The narrowest phones show only the verb: the button shares its line with the card title. */}
      <span>
        Enviar<span className="max-[359px]:sr-only"> feedback</span>
      </span>
    </Button>
  );
}
