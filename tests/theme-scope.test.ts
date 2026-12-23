import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";
import { HEAD_THEME_SCRIPT, allowsTheme, isDark, parseTheme } from "@/lib/theme";

/** Runs the <head> script on a page of a fake browser and returns the `dark` class it left on <html>. */
function runHeadScript(pathname: string, stored: string | null, systemDark: boolean) {
  let dark = false;
  runInNewContext(HEAD_THEME_SCRIPT, {
    location: { pathname },
    localStorage: { getItem: () => stored },
    matchMedia: () => ({ matches: systemDark }),
    document: { documentElement: { classList: { toggle: (_: string, on: boolean) => (dark = on) } } },
  });
  return dark;
}

const APP_PAGES = ["/dashboard", "/routine", "/history", "/history/abc-123", "/exercises", "/exercises/abc-123", "/settings"];
const PUBLIC_PAGES = ["/", "/sign-in", "/sign-up/verify", "/termos", "/privacidade", "/assinar", "/pagina-que-nao-existe", "/dashboards", "/settings-x"];

describe("tema só no app", () => {
  it("quando a página é do app, então segue o tema", () => {
    for (const path of APP_PAGES) expect(allowsTheme(path), path).toBe(true);
  });

  it("quando a página é pública (ou só começa com o mesmo texto), então fica clara", () => {
    for (const path of PUBLIC_PAGES) expect(allowsTheme(path), path).toBe(false);
  });

  it.each([null, "light", "dark", "system"])("quando o salvo é %s, então o script do <head> só escurece páginas do app", (stored) => {
    for (const systemDark of [true, false]) {
      for (const path of APP_PAGES) expect(runHeadScript(path, stored, systemDark), path).toBe(isDark(parseTheme(stored), systemDark));
      for (const path of PUBLIC_PAGES) expect(runHeadScript(path, stored, systemDark), path).toBe(false);
    }
  });
});

describe("404 dentro das seções do app", () => {
  // Caminhos sob uma seção que não existem: o Next responde com a página 404, que é pública e fica clara.
  const NOT_FOUND_PAGES = ["/dashboard/x", "/settings/abc", "/routine/1", "/history/abc/edit", "/exercises/abc/x", "/history/"];

  it("quando o caminho não é seção nem página de detalhe, então fica claro (também no script do <head>)", () => {
    for (const path of NOT_FOUND_PAGES) {
      expect(allowsTheme(path), path).toBe(false);
      expect(runHeadScript(path, "dark", true), path).toBe(false);
    }
  });

  it("quando é página de detalhe válida, então segue o tema (também no script do <head>)", () => {
    for (const path of ["/history/abc-123", "/exercises/abc-123"]) expect(runHeadScript(path, "dark", false), path).toBe(true);
  });
});
