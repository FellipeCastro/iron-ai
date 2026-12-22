"use client";

import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect } from "react";
import { DARK_QUERY } from "@/lib/theme";
import { applyTheme } from "./use-theme";

/** Keeps the page in step with the device theme, with a choice made in another tab and with the current page. */
export function ThemeSync() {
  // Only the app follows the theme: moving between the landing page and the app switches it, before the new page paints.
  const pathname = usePathname();
  useLayoutEffect(applyTheme, [pathname]);

  useEffect(() => {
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
