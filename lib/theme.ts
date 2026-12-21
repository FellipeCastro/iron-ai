/** Color theme of the site. The choice stays in the browser (localStorage); "system" follows the device. */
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

/**
 * Runs inline in <head>, before the first paint, so a dark page never flashes white. Same rule as `isDark`, written as
 * a string because no module is loaded yet at that point.
 */
export const THEME_SCRIPT = `(function(){var t=null;try{t=localStorage.getItem("${THEME_KEY}")}catch(e){}document.documentElement.classList.toggle("dark",t==="dark"||(t!=="light"&&matchMedia("${DARK_QUERY}").matches))})()`;
