"use client";

import { useSyncExternalStore } from "react";
import { DARK_QUERY, NOT_FOUND_MARKER, THEME_COLOR, THEME_KEY, allowsTheme, isDark, parseTheme, type Theme } from "@/lib/theme";

const listeners = new Set<() => void>();
// Keeps the choice for this visit when the browser blocks localStorage.
let blockedStorageTheme: Theme = "system";

function readTheme(): Theme {
  try {
    return parseTheme(localStorage.getItem(THEME_KEY));
  } catch {
    return blockedStorageTheme;
  }
}

/** Puts the current theme on <html> and on the browser bar. Pages outside the app are always light (`allowsTheme`). */
export function applyTheme() {
  const dark =
    allowsTheme(window.location.pathname) &&
    !document.querySelector(`[${NOT_FOUND_MARKER}]`) &&
    isDark(readTheme(), window.matchMedia(DARK_QUERY).matches);
  document.documentElement.classList.toggle("dark", dark);
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    const color = dark ? THEME_COLOR.dark : THEME_COLOR.light;
    if (meta.getAttribute("content") !== color) meta.setAttribute("content", color);
  }
}

function setTheme(theme: Theme) {
  blockedStorageTheme = theme;
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Storage blocked: the choice lasts until the page is reloaded.
  }
  applyTheme();
  listeners.forEach((notify) => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  window.addEventListener("storage", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("storage", notify);
  };
}

export function useTheme() {
  const theme = useSyncExternalStore<Theme>(subscribe, readTheme, () => "system");
  return { theme, setTheme };
}
