import { DASHBOARD_URL, EXERCISES_URL, HISTORY_URL, ROUTINE_URL, SETTINGS_URL } from "@/lib/routes";

/**
 * Color theme of the logged-in app. The choice stays in the browser (localStorage); "system" follows the device.
 * Public pages (landing, sign-in, legal, plan picker, 404) are always light.
 */
export type Theme = "light" | "dark" | "system";

export const THEME_KEY = "theme";
export const DARK_QUERY = "(prefers-color-scheme: dark)";
/** Browser bar color per theme: same values as --background in app/globals.css. */
export const THEME_COLOR = { light: "#ffffff", dark: "#100e13" } as const;

/** The stored value can be anything (or missing): unknown values follow the device. */
export function parseTheme(value: string | null | undefined): Theme {
  return value === "light" || value === "dark" ? value : "system";
}

export function isDark(theme: Theme, systemDark: boolean): boolean {
  return theme === "dark" || (theme === "system" && systemDark);
}

/** Sections of the logged-in app: the only pages that follow the theme. */
export const THEMED_PATHS = [DASHBOARD_URL, ROUTINE_URL, HISTORY_URL, EXERCISES_URL, SETTINGS_URL] as const;

/** Sections with detail pages, one segment deep (`/history/<id>`, `/exercises/<id>`). */
export const DETAIL_PATHS = [HISTORY_URL, EXERCISES_URL] as const;

/**
 * Whether this page may turn dark: a themed section or one of its detail pages. Any other path under a section is a
 * 404, a public page that stays light. A detail id that does not exist is caught by NOT_FOUND_MARKER.
 */
export function allowsTheme(pathname: string): boolean {
  if ((THEMED_PATHS as readonly string[]).includes(pathname)) return true;
  return DETAIL_PATHS.some((path) => {
    const rest = pathname.startsWith(`${path}/`) ? pathname.slice(path.length + 1) : "";
    return rest !== "" && !rest.includes("/");
  });
}

/** Attribute on the 404 page: wherever it renders (a detail id that does not exist), the page stays light. */
export const NOT_FOUND_MARKER = "data-not-found";

/**
 * Runs inline in <head>, before the first paint, so a dark page never flashes white. Same rule as `isDark`, written as
 * a string because no module is loaded yet at that point.
 */
export const THEME_SCRIPT = `(function(){var t=null;try{t=localStorage.getItem("${THEME_KEY}")}catch(e){}document.documentElement.classList.toggle("dark",t==="dark"||(t!=="light"&&matchMedia("${DARK_QUERY}").matches))})()`;

/**
 * The script that goes in <head>: THEME_SCRIPT, run only on pages where `allowsTheme` is true (same rule, as a string).
 * Elsewhere <html> keeps no `dark` class, so public pages are light whatever the stored choice.
 */
export const HEAD_THEME_SCRIPT = `(function(){var p=location.pathname;if(${JSON.stringify(THEMED_PATHS)}.indexOf(p)>=0||${JSON.stringify(DETAIL_PATHS)}.some(function(s){var r=p.indexOf(s+"/")===0?p.slice(s.length+1):"";return r!==""&&r.indexOf("/")<0})){${THEME_SCRIPT}}})()`;
