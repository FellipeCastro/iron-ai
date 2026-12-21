import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { THEME_SCRIPT, isDark, parseTheme } from "@/lib/theme";

/** Runs the inline <head> script against a fake browser and returns whether the page got the `dark` class. */
function runScript(stored: string | null | "blocked", systemDark: boolean) {
  let dark: boolean | undefined;
  runInNewContext(THEME_SCRIPT, {
    localStorage: {
      getItem: () => {
        if (stored === "blocked") throw new Error("SecurityError");
        return stored;
      },
    },
    matchMedia: () => ({ matches: systemDark }),
    document: { documentElement: { classList: { toggle: (_: string, on: boolean) => (dark = on) } } },
  });
  return dark;
}

describe("tema", () => {
  it("quando o valor salvo é desconhecido, então segue o sistema", () => {
    expect([null, undefined, "", "blue"].map(parseTheme)).toEqual(["system", "system", "system", "system"]);
  });

  it.each([null, "light", "dark", "system", "blue"])("quando o salvo é %s, então o script do <head> decide igual a isDark", (stored) => {
    for (const systemDark of [true, false]) expect(runScript(stored, systemDark)).toBe(isDark(parseTheme(stored), systemDark));
  });

  it("quando o localStorage está bloqueado, então o script segue o sistema sem quebrar", () => {
    expect([runScript("blocked", true), runScript("blocked", false)]).toEqual([true, false]);
  });
});
