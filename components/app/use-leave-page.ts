"use client";

import { useEffect, useState } from "react";

/** Goes to a page outside the app (Stripe). `leaving` stays true until the browser really leaves, so the button keeps its spinner. */
export function useLeavePage() {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    // The back button can bring this page back from memory exactly as it was left: spinning.
    const reset = (e: PageTransitionEvent) => e.persisted && setLeaving(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  function leave(url: string) {
    setLeaving(true);
    window.location.assign(url);
  }

  return { leaving, leave };
}
