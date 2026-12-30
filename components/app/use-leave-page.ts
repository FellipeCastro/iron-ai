"use client";

import { useEffect, useState } from "react";

/** The browser has no reliable signal for a canceled or failed navigation: still here after this long, the page is usable again. */
const GIVE_UP_MS = 15_000;

/**
 * Goes to a page outside the app (Stripe). `leaving` stays true until the browser really leaves, so the button keeps its
 * spinner, or until `GIVE_UP_MS` pass. A plain `<a href>` navigates by itself and only calls `markLeaving`.
 */
export function useLeavePage() {
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    // The back button can bring this page back from memory exactly as it was left: spinning.
    const reset = (e: PageTransitionEvent) => e.persisted && setLeaving(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setLeaving(false), GIVE_UP_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  const markLeaving = () => setLeaving(true);

  function leave(url: string) {
    markLeaving();
    window.location.assign(url);
  }

  return { leaving, leave, markLeaving };
}
