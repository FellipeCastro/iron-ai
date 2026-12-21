"use client";

import { useEffect } from "react";
import { DARK_QUERY } from "@/lib/theme";
import { applyTheme } from "./use-theme";

/** Keeps the page in step with the device theme and with a choice made in another tab. */
export function ThemeSync() {
  useEffect(() => {
    applyTheme();
    const media = window.matchMedia(DARK_QUERY);
    media.addEventListener("change", applyTheme);
    window.addEventListener("storage", applyTheme);
    // Next recreates the theme-color metas on each navigation, with the device's color instead of the chosen one.
    const head = new MutationObserver(applyTheme);
    head.observe(document.head, { childList: true });
    return () => {
      head.disconnect();
      media.removeEventListener("change", applyTheme);
      window.removeEventListener("storage", applyTheme);
    };
  }, []);
  return null;
}
