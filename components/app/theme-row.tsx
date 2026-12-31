"use client";

import { SunMoon } from "lucide-react";
import { THEME_OPTIONS } from "@/components/theme/theme-toggle";
import { useTheme } from "@/components/theme/use-theme";
import { parseTheme } from "@/lib/theme";
import { SettingsMenuRow } from "./settings-menu-row";

/** The theme choice in Configurações: the only one on screens without the top header (below `lg`). */
export function ThemeRow() {
  const { theme, setTheme } = useTheme();
  return <SettingsMenuRow icon={SunMoon} label="Tema" value={theme} options={THEME_OPTIONS} onChange={(value) => setTheme(parseTheme(value))} />;
}
